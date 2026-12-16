#!/usr/bin/env python3
"""Email persistent indexing problems that public request monitoring cannot see."""
import argparse
import datetime
import fcntl
import json
from pathlib import Path
import re
import subprocess
import time
import urllib.error
import urllib.request

from request_monitor import advance, atomic_json, pending_event, send_email


IDENTIFIER = re.compile(r"^[a-z_][a-z0-9_]*(\.[a-z_][a-z0-9_]*)?$")
HEX_IDENTIFIER = re.compile(r"^0x[0-9a-f]{64}$")
REORG_PATTERN = ("Reorged block|Encountered unrecoverable reorg|Failed to fetch latest block"
                 "|yunipals_indexer_reorg")
REORGED = re.compile(r"\bINFO\s+Reorged block chain=([a-z0-9_]+) number=(\d+)")
UNRECOVERABLE = re.compile(
    r"\bWARN\s+Encountered unrecoverable reorg chain=([a-z0-9_]+) finalized_block=(\d+)")
FAILED_LATEST = re.compile(r"\bWARN\s+Failed to fetch latest block chain=([a-z0-9_]+) number=(\d+)")
FAILURE_ALERT_INTERVAL_SECONDS = 3600
HINTS = {
    "indexer-ready": "Check yunipals-indexer.service. Ponder reports not ready during recovery.",
    "lag": "Compare index_block and provider wait in the yunipals_indexer_profile journal records.",
    "oldest-transaction": "An open snapshot stops vacuum and slows live indexing. "
                          "SELECT pg_cancel_backend(pid) cancels one query.",
    "dead-rows": "Vacuum cannot keep up, usually because of a long-open transaction.",
    "metadata-worker": "A long query or stall has blocked the yunipals-metadata.service loop.",
    "observation": "Check yunipals-indexer-observer.service. Readiness depends on it.",
    "market": "Impact: sales history may be incomplete or unavailable on this chain. "
              "Check the sales worker and source handover review; chain ingestion lag is a separate signal.",
    "receipts": "Check the shared receipt worker and historical RPC availability. "
                "Collection transfers and protocol receipts share this queue.",
    "production-health": "See /var/lib/yunipals-unified-shared/production-health/latest.json.",
    "reorg-tracking": "Reorg counting cannot read the indexer journal. Check the monitor's "
                      "SupplementaryGroups=systemd-journal setting.",
}


def validate_config(config):
    for key, default in (("max_receipt_age_seconds", 3600),
                         ("max_market_check_age_seconds", 360),
                         ("max_market_stall_seconds", 300),
                         ("max_market_sync_seconds", 1800)):
        config.setdefault(key, default)
        if type(config[key]) is not int or config[key] < 1:
            raise ValueError(f"{key} must be a positive integer")
    for key in ("recovery_checks", "maximum_check_gap_seconds", "max_transaction_seconds",
                "max_worker_heartbeat_age_seconds", "max_observation_age_seconds",
                "max_production_health_age_seconds"):
        if not isinstance(config.get(key), int) or config[key] < 1:
            raise ValueError(f"{key} must be a positive integer")
    if not isinstance(config.get("email_enabled"), bool):
        raise ValueError("email_enabled must be true or false")
    if not HEX_IDENTIFIER.match(config.get("release_id", "")):
        raise ValueError("release_id must be a release hash")
    if not config.get("chains"):
        raise ValueError("Configure at least one chain")
    for name, chain in config["chains"].items():
        if not IDENTIFIER.match(name) or not isinstance(chain.get("chain_id"), int):
            raise ValueError("Invalid chain")
        if not isinstance(chain.get("max_lag_seconds"), int) or chain["max_lag_seconds"] < 1:
            raise ValueError("Invalid chain lag threshold")
    for relation, limit in config.get("max_dead_rows", {}).items():
        if not IDENTIFIER.match(relation) or "." not in relation:
            raise ValueError("Dead-row relations must be schema-qualified identifiers")
        if not isinstance(limit, int) or limit < 1:
            raise ValueError("Invalid dead-row threshold")
    seen = set()
    for item in config.get("market_checkpoints", []):
        if not isinstance(item.get("chain_id"), int) or not re.match(r"^[a-z0-9-]+$", item["name"]):
            raise ValueError("Invalid market checkpoint")
        pair = (item["chain_id"], item["name"])
        if pair in seen or item["chain_id"] not in {c["chain_id"] for c in config["chains"].values()}:
            raise ValueError("Duplicate market checkpoint or unconfigured chain")
        seen.add(pair)
    for database in (config["indexer_database"], config["market_database"]):
        if not IDENTIFIER.match(database["name"]) or "." in database["name"]:
            raise ValueError("Invalid database name")
        if not isinstance(database.get("port", 5432), int):
            raise ValueError("Invalid database port")
    tracking = config.get("reorg_tracking")
    if not tracking or not re.match(r"^[a-z0-9@_.-]+\.service$", tracking.get("unit", "")):
        raise ValueError("reorg_tracking needs the indexer unit")
    if not isinstance(tracking.get("deep_blocks"), int) or tracking["deep_blocks"] < 1:
        raise ValueError("reorg_tracking.deep_blocks must be a positive integer")
    windows = tracking.get("ponder_finality_blocks", {})
    if set(windows) != set(config["chains"]) or not all(
            isinstance(value, int) and value >= 1 for value in windows.values()):
        raise ValueError("reorg_tracking.ponder_finality_blocks must cover every chain")
    expected = {"indexer-ready", "lag", "oldest-transaction", "dead-rows", "metadata-worker",
                "observation", "market", "receipts", "production-health", "reorg-tracking"}
    checks = config.get("failure_checks", {})
    checks.setdefault("receipts", 5)
    if set(checks) != expected or not all(isinstance(v, int) and v >= 1 for v in checks.values()):
        raise ValueError("failure_checks must set a positive count for every family")
    return config


def query_json(database, sql, run=subprocess.run):
    # Limits are set for every statement so that this monitor cannot become the
    # long-open transaction it reports. Peer authentication holds no credentials.
    result = run(
        ["psql", "-X", "-A", "-t", "-q", "-v", "ON_ERROR_STOP=1", "-d", database["name"],
         "-p", str(database.get("port", 5432)), "-c", sql],
        capture_output=True, text=True, timeout=20, check=False,
        env={"PATH": "/usr/bin:/bin", "PGCONNECT_TIMEOUT": "5",
             "PGOPTIONS": "-c statement_timeout=10000 -c lock_timeout=2000 "
                          "-c idle_in_transaction_session_timeout=10000 "
                          "-c default_transaction_read_only=on"})
    if result.returncode != 0:
        raise RuntimeError("Database read failed")
    return json.loads(result.stdout)


def http_status(url, opener=urllib.request.urlopen):
    try:
        with opener(url, timeout=8) as response:
            return response.status, response.read(1024 * 1024)
    except urllib.error.HTTPError as error:
        return error.code, b""


def indexer_sql(config):
    relations = ",".join(f"'{relation}'" for relation in config.get("max_dead_rows", {}))
    return f"""SELECT json_build_object(
  'oldest',(SELECT row_to_json(x) FROM (
    SELECT pid,usename AS "user",application_name AS application,state,
      round(extract(epoch FROM now()-xact_start))::bigint AS seconds,
      left(regexp_replace(query,'\\s+',' ','g'),120) AS query
    FROM pg_stat_activity
    WHERE datname=current_database() AND backend_type='client backend'
      AND backend_xmin IS NOT NULL AND pid<>pg_backend_pid()
    ORDER BY xact_start LIMIT 1) x),
  'dead',(SELECT json_object_agg(schemaname||'.'||relname,n_dead_tup) FROM pg_stat_all_tables
    WHERE schemaname||'.'||relname=ANY(ARRAY[{relations}]::text[])),
  'receiptSchema',(SELECT physical_schema FROM yunipals_indexer_control.release
    WHERE id='{config["release_id"]}'),
  'workerAge',(SELECT round(extract(epoch FROM now()-last_worker_at))::bigint
    FROM metadata.publication_runtime),
  'observations',(SELECT json_object_agg(chain_id,json_build_object(
      'age',round(extract(epoch FROM now())-observed_at_ms/1000.0)::bigint,'error',error_code))
    FROM yunipals_indexer_control.chain_status WHERE release_id='{config["release_id"]}'))"""


def bnb_receipt_sql(schema):
    # Jobs outlive releases and reorgs. Only count work the current worker can claim.
    if not schema or not re.fullmatch(r"[a-z_][a-z0-9_]*", schema):
        raise ValueError("Invalid receipt schema")
    return f"""WITH pending AS (
      SELECT j.block_number,j.block_hash,j.transaction_hash,j.attempts,j.error_code
      FROM yunipals_indexer_control.receipt_job j
      JOIN "{schema}".transaction_candidate c USING(chain_id,block_number,block_hash,transaction_hash)
      WHERE j.chain_id=56
    ), oldest AS (
      SELECT * FROM pending ORDER BY block_number,transaction_hash LIMIT 1
    )
    SELECT json_build_object(
      'pending',count(*),'untouched',count(*) FILTER (WHERE attempts=0),
      'runtimeFailures',count(*) FILTER (WHERE error_code='receipt_runtime_rpc_unavailable'),
      'oldestBlockAgeSeconds',(SELECT round(extract(epoch FROM now())-e.timestamp)::bigint
        FROM oldest o JOIN "{schema}".canonical_event e USING(block_hash,transaction_hash)
        WHERE e.chain_id=56 LIMIT 1),
      'verified15m',(SELECT count(*) FROM yunipals_indexer_control.transaction_evidence
        WHERE chain_id=56 AND verified_at>=now()-interval '15 minutes'))
    FROM pending"""


def receipt_health(queue, limit):
    if not queue or (queue["pending"] and queue["oldestBlockAgeSeconds"] is None):
        return read_failed("BNB receipt queue or oldest block unavailable")
    age = queue["oldestBlockAgeSeconds"] or 0
    detail = (f"BNB receipts: {queue['pending']} pending, {queue['untouched']} unattempted, "
              f"{queue['runtimeFailures']} code lookup failures, oldest block {age}s old, "
              f"{queue['verified15m']} verified in 15 minutes")
    if age >= 900 and not queue["verified15m"]:
        return bad(detail, "receipt_stall")
    if age > limit:
        return {**bad(detail, "receipt_backlog"), "severity": "warning"}
    return good(detail)


def market_sql(config):
    pairs = ",".join(f"({item['chain_id']},'{item['name']}')"
                     for item in config.get("market_checkpoints", []))
    return f"""SELECT coalesce(json_object_agg(c.chain_id::text||':'||c.name,json_build_object(
      'state',c.state,'error',c.last_error_code,'block',c.block_number::text,
      'checkedAge',round(extract(epoch FROM now()-c.checked_at))::bigint,
      'position',json_build_array(c.block_number::text,i.cursor->'completed',i.cursor->'after'),
      'releaseId',i.release_id,'reviewHash',r.review_hash,'selectedAt',r.applied_at)), '{{}}'::json)
    FROM yunipals_market.checkpoint c
    LEFT JOIN yunipals_market.shared_indexer_consumer i ON i.chain_id=c.chain_id
      AND i.consumer=CASE WHEN c.name='bnb-sales' THEN 'bnb-sales'
        ELSE 'collection-sales:'||CASE c.chain_id WHEN 1 THEN 'ethereum'
          WHEN 137 THEN 'polygon' WHEN 8453 THEN 'base' END END
    LEFT JOIN LATERAL (SELECT review_hash,applied_at FROM yunipals_market.marketplace_source_review
      WHERE consumer=i.consumer AND target_mode='unified'
        AND target_configuration->>'releaseId'=i.release_id
      ORDER BY applied_at DESC LIMIT 1) r ON true
    WHERE c.source='chain' AND (c.chain_id,c.name) IN ({pairs})"""


def market_identifier(item):
    return f"market-{item['chain_id']}-{item['name']}"


def market_progress(sample, previous, now, config):
    """Observe committed positions, not heartbeat/progress_at timestamps.

    A live replay stays unhealthy even while advancing. A target/heartbeat can
    change without consuming anything, so neither is evidence of progress.
    """
    market = sample.get("market")
    if not market:
        return
    old = previous.get("latest", {}).get("market", {})
    continuous = (0 <= now - previous.get("checked_at", now) <= config["maximum_check_gap_seconds"]
                  and old.get("releaseId") == market.get("releaseId"))
    changed = (continuous and bool(old) and old.get("position") != market.get("position"))
    since = old.get("progressSince", now) if continuous and not changed else now
    market["progressSince"] = since
    market["progressObserved"] = changed or (continuous and old.get("progressObserved", False))
    syncing = market.get("state") == "syncing"
    # Keep consecutive syncing duration across gaps/source changes. Progress
    # comparisons, unlike elapsed syncing time, require continuous checks.
    market["syncSince"] = (old.get("syncSince", now)
                           if syncing and old.get("state") == "syncing" else now)
    elapsed = max(0, round(now - market["syncSince"]))
    stopped = max(0, round(now - since))
    if syncing:
        if sample["reason"] == "sales_syncing":
            if stopped >= config["max_market_stall_seconds"]:
                sample.update(reason="sales_stalled", severity="alert")
            elif elapsed >= config["max_market_sync_seconds"]:
                sample.update(reason="sales_sync_overdue", severity="alert")
        movement = (f"no committed position change for {stopped}s"
                    if stopped >= config["max_market_stall_seconds"]
                    else "advancing" if market["progressObserved"] else "observing progress")
        sample["detail"] += f"; replay {movement}; syncing observed for {elapsed}s"
    sample["detail"] += (f"; confirmed through block {market.get('block') or 'unknown'}"
                         f"; checkpoint age {market.get('checkedAge')}s")
    if market.get("behindBlocks") is not None:
        sample["detail"] += f"; {market['behindBlocks']} blocks behind indexed head"
    if market.get("releaseId"):
        sample["detail"] += f"; source release {market['releaseId']}"
    if market.get("reviewHash"):
        sample["detail"] += f"; handover review {market['reviewHash']} at {market['selectedAt']}"


def bad(detail, reason="threshold_exceeded"):
    return {"ok": False, "reason": reason, "detail": detail}


def good(detail):
    return {"ok": True, "reason": None, "detail": detail}


def read_failed(detail):
    return bad(detail, "read_failed")


def collect(config, now, production_health=None, query=query_json, status=http_status):
    samples = {}
    families = {}

    def record(identifier, family, sample):
        samples[identifier] = sample
        families[identifier] = family

    url = config["ponder_url"]
    try:
        code, _ = status(f"{url}/ready")
        record("indexer-ready", "indexer-ready",
               good("Ponder is ready") if code == 200 else bad(f"/ready returned HTTP {code}"))
    except Exception:
        record("indexer-ready", "indexer-ready", read_failed("Ponder did not answer /ready"))
    lag = {}
    heads = {}
    try:
        code, body = status(f"{url}/status")
        if code != 200:
            raise RuntimeError("Status unavailable")
        for name, chain in json.loads(body).items():
            lag[name] = round(now - chain["block"]["timestamp"])
            heads[name] = chain["block"].get("number")
    except Exception:
        lag = None
    for name, chain in config["chains"].items():
        identifier = f"lag-{name}"
        if lag is None or name not in lag:
            record(identifier, "lag", read_failed(f"No indexed block reported for {name}"))
        elif lag[name] > chain["max_lag_seconds"]:
            record(identifier, "lag",
                   bad(f"{name} is {lag[name]}s behind (limit {chain['max_lag_seconds']}s)"))
        else:
            record(identifier, "lag", good(f"{name} is {lag[name]}s behind"))

    try:
        indexer = query(config["indexer_database"], indexer_sql(config))
    except Exception:
        indexer = None
    oldest = indexer.get("oldest") if indexer else None
    if indexer is None:
        record("oldest-transaction", "oldest-transaction", read_failed("Indexer database read failed"))
    elif oldest and oldest["seconds"] > config["max_transaction_seconds"]:
        record("oldest-transaction", "oldest-transaction", bad(
            f"pid {oldest['pid']}, user {oldest['user']}, application "
            f"{oldest['application'] or '(none)'}, {oldest['state']}, open "
            f"{oldest['seconds']}s (limit {config['max_transaction_seconds']}s): {oldest['query']}"))
    else:
        record("oldest-transaction", "oldest-transaction",
               good(f"Oldest snapshot is {oldest['seconds'] if oldest else 0}s old"))
    dead = (indexer or {}).get("dead") or {}
    for relation, limit in config.get("max_dead_rows", {}).items():
        identifier = f"dead-rows-{relation}"
        if indexer is None or relation not in dead:
            record(identifier, "dead-rows", read_failed(f"No dead-row count for {relation}"))
        elif dead[relation] > limit:
            record(identifier, "dead-rows", bad(f"{relation} has {dead[relation]} dead rows (limit {limit})"))
        else:
            record(identifier, "dead-rows", good(f"{relation} has {dead[relation]} dead rows"))
    age = (indexer or {}).get("workerAge")
    if age is None:
        record("metadata-worker", "metadata-worker", read_failed("No metadata worker heartbeat"))
    elif age > config["max_worker_heartbeat_age_seconds"]:
        record("metadata-worker", "metadata-worker", bad(
            f"Last heartbeat {age}s ago (limit {config['max_worker_heartbeat_age_seconds']}s)"))
    else:
        record("metadata-worker", "metadata-worker", good(f"Last heartbeat {age}s ago"))
    receipts = None
    if any(item["chain_id"] == 56 for item in config.get("market_checkpoints", [])):
        try:
            receipts = query(config["indexer_database"], bnb_receipt_sql(indexer["receiptSchema"]))
        except Exception:
            pass
        record("receipts-bnb", "receipts", receipt_health(receipts, config["max_receipt_age_seconds"]))
    observations = (indexer or {}).get("observations") or {}
    for name, chain in config["chains"].items():
        identifier = f"observation-{name}"
        observed = observations.get(str(chain["chain_id"]))
        if not observed or observed.get("age") is None:
            record(identifier, "observation", read_failed(f"No chain observation for {name}"))
        elif observed["error"]:
            record(identifier, "observation", bad(f"{name} observation error: {observed['error']}"))
        elif observed["age"] > config["max_observation_age_seconds"]:
            record(identifier, "observation", bad(f"{name} last observed {observed['age']}s ago"))
        else:
            record(identifier, "observation", good(f"{name} observed {observed['age']}s ago"))

    try:
        market = query(config["market_database"], market_sql(config))
    except Exception:
        market = None
    for item in config.get("market_checkpoints", []):
        identifier = market_identifier(item)
        checkpoint = (market or {}).get(f"{item['chain_id']}:{item['name']}")
        chain = next(name for name, c in config["chains"].items() if c["chain_id"] == item["chain_id"])
        label = f"{chain} sales history ({item['name']})"
        if not checkpoint:
            record(identifier, "market", read_failed(f"No checkpoint for {label}"))
            continue
        detail = f"{label} is {checkpoint['state']}"
        if checkpoint.get("error"):
            detail += f" ({checkpoint['error']})"
        checkpoint_age = checkpoint.get("checkedAge")
        if checkpoint_age is None or checkpoint_age < -30 or checkpoint_age > config["max_market_check_age_seconds"]:
            sample = bad(detail + "; checkpoint heartbeat missing or stale", "sales_stale")
        elif checkpoint["state"] == "available" and not checkpoint.get("error"):
            sample = good(detail)
        elif checkpoint["state"] == "syncing" and checkpoint.get("error") in (None, "canonical_replay_required"):
            sample = {**bad(detail, "sales_syncing"), "severity": "warning"}
        else:
            sample = bad(detail, "sales_unavailable")
        # The database query returns only operational metadata, never credentials.
        sample["market"] = dict(checkpoint)
        head = heads.get(chain)
        block = checkpoint.get("block")
        if head is not None and block is not None:
            sample["market"]["behindBlocks"] = max(0, int(head) - int(block))
        record(identifier, "market", sample)

    if production_health is None:
        record("production-health", "production-health", read_failed("Report could not be read"))
    else:
        checked = datetime.datetime.fromisoformat(production_health["checkedAt"]).timestamp()
        report_age = round(now - checked)
        if report_age > config["max_production_health_age_seconds"]:
            record("production-health", "production-health", bad(f"Report is {report_age}s old"))
        elif production_health["healthy"] is not True:
            failures = ", ".join(str(item) for item in production_health.get("failures", [])[:8])
            record("production-health", "production-health", bad(f"Failing: {failures}"))
        else:
            record("production-health", "production-health", good("Healthy"))
    return samples, families, {"lag": lag, "oldest": oldest, "dead": dead, "workerAge": age,
                               "bnbReceipts": receipts}


def journal_reorgs(config, directory, since=None, run=subprocess.run, timeout=60):
    """Return reorg events logged by the indexer since the last read.

    The cursor file makes each read incremental. Without one, only recent entries
    are read so that a first run cannot scan days of journal within the timeout.
    """
    tracking = config["reorg_tracking"]
    cursor = directory / "journal.cursor"
    arguments = ["journalctl", "-u", tracking["unit"], "--no-pager", "-o", "json",
                 "--output-fields=MESSAGE,__REALTIME_TIMESTAMP,__CURSOR",
                 "--grep", REORG_PATTERN]
    if since is not None:
        arguments += ["--since", since]
    else:
        if not cursor.exists():
            arguments += ["--since", "-5min"]
        arguments += [f"--cursor-file={cursor}"]
    result = run(arguments, capture_output=True, text=True, timeout=timeout, check=False)
    # journalctl exits 1 without an error message when no entry matches.
    if result.returncode not in (0, 1) or (result.returncode == 1 and result.stderr.strip()):
        raise RuntimeError("Journal read failed")
    windows = tracking["ponder_finality_blocks"]
    names = {chain["chain_id"]: name for name, chain in config["chains"].items()}
    events = []
    pending = {}
    for line in result.stdout.splitlines():
        try:
            entry = json.loads(line)
            message = entry["MESSAGE"]
            at = datetime.datetime.fromtimestamp(
                int(entry["__REALTIME_TIMESTAMP"]) / 1e6, datetime.timezone.utc).isoformat()
        except (ValueError, KeyError, TypeError):
            continue
        event = None
        match = FAILED_LATEST.search(message)
        if match and match.group(1) in pending:
            # Ponder logs the block it received right after the warning. A block
            # older than Ponder's finalized block is a stale provider response:
            # a real reorg past finality would deliver a newer block.
            unrecoverable = pending.pop(match.group(1))
            unrecoverable["receivedBlock"] = int(match.group(2))
            if unrecoverable["receivedBlock"] < unrecoverable["block"]:
                unrecoverable.update(kind="stale_provider_response", deep=False)
            continue
        match = REORGED.search(message)
        if match:
            event = {"chain": match.group(1), "kind": "reorg", "block": int(match.group(2)),
                     "depth": None}
        match = UNRECOVERABLE.search(message)
        if match:
            event = {"chain": match.group(1), "kind": "beyond_ponder_window",
                     "block": int(match.group(2)), "depth": None}
        if event is None and message.startswith("{"):
            try:
                record = json.loads(message)
            except ValueError:
                record = {}
            if (record.get("event") == "yunipals_indexer_reorg"
                    and record.get("chainId") in names and isinstance(record.get("depth"), int)):
                event = {"chain": names[record["chainId"]], "kind": "reorg_depth",
                         "block": record.get("commonAncestorBlock"), "depth": record["depth"]}
        if event is None or event["chain"] not in windows:
            continue
        # A reorg past Ponder's finality window is deeper than that window, so it
        # counts as deep when the window is at least the tracked depth.
        event["deep"] = (
            event["kind"] == "beyond_ponder_window" and windows[event["chain"]] >= tracking["deep_blocks"]
        ) or (event["depth"] is not None and event["depth"] > tracking["deep_blocks"])
        event.update(at=at, cursor=entry.get("__CURSOR"))
        if event["kind"] == "beyond_ponder_window":
            event["receivedBlock"] = None
            pending[event["chain"]] = event
        events.append(event)
    return events


def record_reorgs(directory, events):
    """Append new events to the long-term record, skipping ones already stored."""
    path = directory / "reorgs.jsonl"
    known = set()
    if path.exists():
        for line in path.read_text().splitlines():
            try:
                known.add(json.loads(line).get("cursor"))
            except ValueError:
                continue
    added = [event for event in events if event["cursor"] not in known]
    if added:
        with path.open("a") as output:
            path.chmod(0o600)
            for event in added:
                output.write(json.dumps(event) + "\n")
    return len(added)


def reorg_summary(directory, now):
    path = directory / "reorgs.jsonl"
    events = []
    if path.exists():
        for line in path.read_text().splitlines():
            try:
                events.append(json.loads(line))
            except ValueError:
                continue
    windows = {"24h": 86400, "7d": 7 * 86400, "30d": 30 * 86400}
    summary = {}
    for event in events:
        moment = datetime.datetime.fromisoformat(event["at"]).timestamp()
        chain = summary.setdefault(event["chain"], {
            name: {"reorgs": 0, "deep": 0, "stale": 0} for name in (*windows, "all")})
        for name, seconds in (*windows.items(), ("all", None)):
            if seconds is None or now - moment <= seconds:
                if event["kind"] == "stale_provider_response":
                    chain[name]["stale"] += 1
                    continue
                if event["kind"] != "reorg_depth":
                    chain[name]["reorgs"] += 1
                chain[name]["deep"] += 1 if event["deep"] else 0
    first = min((event["at"] for event in events), default=None)
    deep = [event for event in events if event["deep"]]
    stale = [event for event in events if event["kind"] == "stale_provider_response"]
    return {"since": first, "chains": summary, "latestDeep": deep[-10:], "latestStale": stale[-5:]}


def rule(config, family):
    return {"failure_checks": config["failure_checks"][family],
            "recovery_checks": config["recovery_checks"],
            "maximum_check_gap_seconds": config["maximum_check_gap_seconds"]}


def notification(events, states, families, metrics):
    lines = ["Yunipals indexer health monitoring", ""]
    for identifier, event in events:
        label = ("WARNING" if event == "alert" and
                 states[identifier]["latest"].get("severity") == "warning" else event.upper())
        lines.append(f"{label}: {identifier}")
        lines.append(states[identifier]["latest"]["detail"])
        if event == "alert":
            lines.append(HINTS[families[identifier]])
        lines.append("")
    lines.append(f"Chain lag in seconds: {json.dumps(metrics['lag'])}")
    lines.append("")
    lines.append("Per-minute history is in /var/lib/yunipals-indexer-health-monitor.")
    lines.append("No automatic changes were made.")
    alerts = [identifier for identifier, event in events if event == "alert"]
    kind = ("ALERT" if any(states[i]["latest"].get("severity") != "warning" for i in alerts)
            else "WARNING" if alerts else "RECOVERED")
    names = ", ".join(identifier for identifier, _ in events[:4])
    if len(events) > 4:
        names += f" and {len(events) - 4} more"
    scope = "sales history" if all(families[i] == "market" for i, _ in events) else "indexer health"
    return f"[Yunipals] {kind}: {scope}: {names}", "\n".join(lines)


def cycle(config, directory, production_health=None, read=collect, deliver=send_email, now=None,
          reorgs=journal_reorgs):
    now = time.time() if now is None else now
    state_file = directory / "state.json"
    # A corrupt existing state is an error, not an excuse to send duplicate alerts.
    previous = json.loads(state_file.read_text()) if state_file.exists() else {}
    # These were the two original configured checks. Preserve active incidents
    # on upgrade without assigning Base's old state to Ethereum or Polygon.
    for chain_id, name in ((56, "bnb-sales"), (8453, "seaport-sales")):
        old = f"market-{name}"
        new = f"market-{chain_id}-{name}"
        if new not in previous and old in previous:
            previous[new] = previous[old]
    samples, families, metrics = read(config, now, production_health)
    try:
        metrics["newReorgs"] = record_reorgs(directory, reorgs(config, directory))
        samples["reorg-tracking"] = good("Indexer journal read")
    except Exception:
        metrics["newReorgs"] = None
        samples["reorg-tracking"] = read_failed("Indexer journal could not be read")
    families["reorg-tracking"] = "reorg-tracking"
    states = {}
    events = []
    for identifier, sample in samples.items():
        limits = rule(config, families[identifier])
        prior = previous.get(identifier, {})
        if families[identifier] == "market":
            market_progress(sample, prior, now, config)
        states[identifier] = advance(prior, sample, now, limits)
        state = states[identifier]
        if families[identifier] in ("market", "receipts"):
            urgent = not sample["ok"] and sample.get("severity") != "warning"
            contiguous = 0 <= now - prior.get("checked_at", now) <= config["maximum_check_gap_seconds"]
            state["urgent_checks"] = ((prior.get("urgent_checks", 0) if contiguous else 0) + 1
                                      if urgent else 0)
            # Escalate a delivered warning once if the worker later stalls or
            # fails. A failed escalation delivery remains pending for retry.
            if (state.get("active") and state.get("notified")
                    and state.get("notified_severity") == "warning"
                    and state["urgent_checks"] >= limits["failure_checks"]):
                state["notified"] = False
        event = pending_event(states[identifier], limits)
        if event:
            events.append((identifier, event))
    atomic_json(state_file, states)
    delivery = "disabled" if not config["email_enabled"] else "idle"
    if events and config["email_enabled"]:
        try:
            deliver(*notification(events, states, families, metrics))
        except Exception:
            # Keep events pending and retry next minute. Do not print SMTP errors/credentials.
            delivery = "failed"
        else:
            for identifier, event in events:
                states[identifier]["notified"] = event == "alert"
                states[identifier]["notified_severity"] = states[identifier]["latest"].get("severity", "alert")
                states[identifier]["notification_at"] = now
            atomic_json(state_file, states)
            delivery = "sent"
    report = {"checkedAt": datetime.datetime.fromtimestamp(now, datetime.timezone.utc).isoformat(),
              "failing": sorted(i for i, sample in samples.items() if not sample["ok"]),
              "metrics": metrics, "pendingEvents": events, "emailDelivery": delivery}
    report["sales"] = {i: sample for i, sample in samples.items() if families[i] == "market"}
    atomic_json(directory / "latest.json", report)
    history = directory / f"samples-{report['checkedAt'][:10]}.jsonl"
    with history.open("a") as output:
        history.chmod(0o600)
        output.write(json.dumps(report) + "\n")
    for old in directory.glob("samples-????-??-??.jsonl"):
        if old.stat().st_mtime < now - 7 * 86400:
            old.unlink()
    return report


def report_monitor_failure(directory, deliver=send_email, now=None):
    # Failures here would otherwise be silent, so send at most one email an hour.
    now = time.time() if now is None else now
    marker = directory / "failure-alert"
    if marker.exists() and now - marker.stat().st_mtime < FAILURE_ALERT_INTERVAL_SECONDS:
        return False
    deliver("[Yunipals] ALERT: indexer health monitor is failing",
            "The indexer health monitor could not complete a check. Its alerts are not working.\n"
            "Run: journalctl -u yunipals-indexer-health-monitor.service")
    marker.touch()
    return True


def read_production_health(path):
    try:
        return json.loads(Path(path).read_text())
    except (OSError, ValueError):
        return None


def print_reorg_report(summary):
    print("Reorgs the indexer saw, per chain, as 'all (deeper than 30 blocks)'. Shallow ones can")
    print("include providers briefly disagreeing, not only real chain reorgs.")
    print(f"Records start: {summary['since'] or 'none yet'}\n")
    print(f"{'chain':10} {'24h':>12} {'7 days':>12} {'30 days':>12} {'all':>12}  stale provider blocks (all)")
    for chain, counts in sorted(summary["chains"].items()):
        cells = [f"{counts[w]['reorgs']} ({counts[w]['deep']})" for w in ("24h", "7d", "30d", "all")]
        print(f"{chain:10} " + " ".join(f"{cell:>12}" for cell in cells) + f"  {counts['all']['stale']}")
    if not summary["chains"]:
        print("No reorgs recorded.")
    print("\nLatest deep reorgs:")
    for event in summary["latestDeep"]:
        detail = f"depth {event['depth']}" if event["depth"] else "beyond Ponder's finality window"
        print(f"  {event['at'][:19]}  {event['chain']}  block {event['block']}  {detail}")
    if not summary["latestDeep"]:
        print("  none")
    print("\nLatest stale provider blocks (Ponder reported an unrecoverable reorg, but the block it")
    print("received was older than its finalized block, so this was not a reorg):")
    for event in summary["latestStale"]:
        print(f"  {event['at'][:19]}  {event['chain']}  received {event['receivedBlock']}, "
              f"finalized {event['block']}")
    if not summary["latestStale"]:
        print("  none")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--config")
    parser.add_argument("--state-dir", required=True)
    parser.add_argument("--production-health")
    parser.add_argument("--test-email", action="store_true")
    parser.add_argument("--reorg-report", action="store_true")
    parser.add_argument("--backfill-reorgs", metavar="SINCE")
    args = parser.parse_args()
    directory = Path(args.state_dir)
    if args.reorg_report:
        print_reorg_report(reorg_summary(directory, time.time()))
        return
    if not args.config:
        parser.error("--config is required")
    if not args.production_health and not (args.backfill_reorgs or args.test_email):
        parser.error("--production-health is required for checks")
    config = validate_config(json.loads(Path(args.config).read_text()))
    directory.mkdir(parents=True, exist_ok=True, mode=0o700)
    with (directory / "run.lock").open("w") as lock:
        # Scheduled checks skip a run that overlaps another. A manual import or test
        # email waits instead: a check takes seconds, and skipping would do nothing.
        manual = bool(args.backfill_reorgs or args.test_email)
        try:
            fcntl.flock(lock, fcntl.LOCK_EX if manual else fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return
        if args.backfill_reorgs:
            # Days of journal take minutes to scan, unlike the per-minute incremental reads.
            added = record_reorgs(directory, journal_reorgs(config, directory, args.backfill_reorgs,
                                                            timeout=1800))
            print(json.dumps({"backfilledReorgs": added}))
            return
        if args.test_email:
            if not config["email_enabled"]:
                raise ValueError("Email is disabled")
            send_email("[Yunipals] Indexer health monitoring test",
                       "Email delivery for indexer health monitoring is configured.")
            print(json.dumps({"testEmail": "accepted_by_smtp"}))
            return
        try:
            result = cycle(config, directory, read_production_health(args.production_health))
        except Exception:
            report_monitor_failure(directory)
            raise
        print(json.dumps(result))
        if result["emailDelivery"] == "failed":
            raise SystemExit(1)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        print(json.dumps({"error": "indexer_health_monitor_failed_check_configuration_or_state"}))
        raise SystemExit(1)
