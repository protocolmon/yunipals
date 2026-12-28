-- Session-local helpers only. The caller runs one chain per short READ COMMITTED
-- transaction. Never reuse a snapshot taken before acquiring the writer locks.
CREATE TEMP TABLE positions (source text, chain_id bigint, checkpoint text
  CHECK (checkpoint ~ '^[0-9]{75}$') NOT NULL) ON COMMIT DELETE ROWS;
CREATE TEMP TABLE pins (height bigint, hash text) ON COMMIT DELETE ROWS;

CREATE FUNCTION pg_temp.require(ok boolean, reason text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF ok IS NOT TRUE THEN RAISE EXCEPTION 'cache: %', reason; END IF;
END $$;

CREATE FUNCTION pg_temp.prune(
  network bigint, batch integer, expected_release text, expected_oid oid,
  expected_file oid, market jsonb, apply_changes boolean
) RETURNS jsonb LANGUAGE plpgsql VOLATILE AS $$
DECLARE
  ns text;
  history text[] := ARRAY[]::text[];
  limit_at bigint;
  trim_from bigint;
  lower_bound bigint;
  stop_at bigint;
  cutoff bigint := floor(extract(epoch FROM statement_timestamp()))::bigint-14*86400;
  max_height bigint;
  bands int8multirange;
  covered int8multirange;
  interior int8multirange;
  original nummultirange;
  trimmed nummultirange;
  fragment text := 'block_'||network||'_1_0';
  found_rows bigint;
  victims bigint[];
  affected bigint;
BEGIN
  -- SHARE NOWAIT lets readers continue. If any writer already has a conflicting
  -- lock, give up the entire batch. The outer statement has a subsecond timeout.
  LOCK TABLE yunipals_indexer_control.active_release, yunipals_indexer_control.release,
    @read@._unified_read_release, @app@._ponder_meta,
    @app@.chain_checkpoint, @app@.canonical_event, @app@.transaction_candidate,
    ponder_sync.blocks, ponder_sync.intervals, ponder_sync.logs, ponder_sync.transactions,
    ponder_sync.transaction_receipts, ponder_sync.rpc_request_results, ponder_sync.traces,
    ponder_sync.factory_addresses, yunipals_indexer_control.chain_status,
    yunipals_indexer_control.chain_anchor, yunipals_indexer_control.transaction_evidence,
    yunipals_indexer_control.receipt_job, yunipals_indexer_control.receipt_discovery
    IN SHARE MODE NOWAIT;
  PERFORM pg_temp.require(current_setting('server_version_num')::integer/10000=16
    AND current_setting('transaction_isolation')='read committed'
    AND batch BETWEEN 1 AND 4096 AND network IN (1,56,137,8453)
    AND to_regnamespace('yunipals_cache_rollback') IS NULL
    AND 'ponder_sync.blocks'::regclass::oid=expected_oid
    AND pg_relation_filenode('ponder_sync.blocks')=expected_file,
    'unexpected cache identity or pending rollback');
  PERFORM pg_temp.require(EXISTS(
    SELECT FROM @read@._unified_read_release l
    JOIN yunipals_indexer_control.release r ON r.id=l.release_id AND r.manifest_hash=l.manifest_hash
    JOIN @app@._ponder_meta m ON m.key='app' AND m.value->>'build_id'=r.build_id
    WHERE l.singleton AND r.id=expected_release AND r.physical_schema=current_setting('cache.app')
      AND m.value->>'is_dev'='0' AND m.value->>'version'='6'
      AND m.value->>'is_locked'='1' AND m.value->>'is_ready'='1'
      AND extract(epoch FROM clock_timestamp())*1000-(m.value->>'heartbeat_at')::bigint BETWEEN 0 AND 180000
    ) AND NOT EXISTS (SELECT FROM yunipals_indexer_control.active_release WHERE release_id<>expected_release),
    'release changed or indexer not ready');
  PERFORM pg_temp.require((SELECT array_agg(b.chain_id::bigint ORDER BY b.chain_id)
    FROM unnest(ARRAY['ethereum','bnb','polygon','base']) c
    CROSS JOIN LATERAL @read@.source_boundary(c) b
    WHERE b.release_id=expected_release AND b.ready)=ARRAY[1,56,137,8453]::bigint[],
    'ownership sources unavailable');

  FOR ns IN SELECT n.nspname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE c.relname='_ponder_checkpoint' AND c.relkind='r' ORDER BY c.oid
  LOOP
    EXECUTE format('LOCK TABLE %I._ponder_checkpoint IN SHARE MODE NOWAIT',ns);
    IF ns<>current_setting('cache.app') AND to_regclass(format('%I._ponder_meta',ns)) IS NOT NULL THEN
      EXECUTE format('LOCK TABLE %I._ponder_meta IN SHARE MODE NOWAIT',ns);
      -- Old crashed releases can have a permanent lock flag. Only tolerate
      -- those whose last valid heartbeat predates the entire retention window.
      EXECUTE format('SELECT pg_temp.require(NOT EXISTS (
        SELECT FROM %I._ponder_meta WHERE key=''app'' AND value->>''is_locked''=''1''
          AND ((value->>''heartbeat_at'')::bigint BETWEEN 1 AND $1*1000) IS NOT TRUE),
        ''another indexer is active'')',ns) USING cutoff;
    END IF;
    EXECUTE format('INSERT INTO positions
      SELECT %L,chain_id,unnest(ARRAY[safe_checkpoint,finalized_checkpoint,latest_checkpoint])
      FROM %I._ponder_checkpoint',ns,ns);
    IF ns=current_setting('cache.app') OR to_regclass(format('%I.chain_block',ns)) IS NOT NULL THEN
      EXECUTE format('LOCK TABLE %I.chain_block IN SHARE MODE NOWAIT',ns);
      history := array_append(history,ns);
    END IF;
  END LOOP;
  PERFORM pg_temp.require((SELECT array_agg(DISTINCT chain_id ORDER BY chain_id)
    FROM positions WHERE source=current_setting('cache.app'))=ARRAY[1,56,137,8453]::bigint[]
    AND NOT EXISTS(SELECT FROM positions WHERE chain_id NOT IN (1,56,137,8453)),
    'incomplete checkpoints');
  SELECT range_agg(int8range(n-4096,n+4097)),
    min(n) FILTER(WHERE source=current_setting('cache.app'))-4096
    INTO bands,max_height
  FROM (SELECT source,substr(checkpoint,27,16)::bigint n FROM positions WHERE chain_id=network) p;

  PERFORM pg_temp.require(NOT EXISTS (SELECT FROM ponder_sync.intervals
    WHERE left(fragment_id,4)<>'log_' AND fragment_id<>'block_'||chain_id||'_1_0')
    AND (SELECT array_agg(chain_id::bigint ORDER BY chain_id) FROM ponder_sync.intervals
      WHERE left(fragment_id,6)='block_')=ARRAY[1,56,137,8453]::bigint[],
    'unsupported block filters');
  SELECT blocks INTO STRICT original FROM ponder_sync.intervals
    WHERE chain_id=network AND fragment_id=fragment;
  -- Ponder encodes covered heights first..last as numeric [first,last+1].
  -- Operate on integer half-open ranges, keeping both original edge headers.
  PERFORM pg_temp.require(NOT isempty(original) AND NOT EXISTS (
    SELECT FROM unnest(original) r WHERE NOT lower_inc(r) OR NOT upper_inc(r)
      OR lower(r)<>trunc(lower(r)) OR upper(r)<>trunc(upper(r))
      OR lower(r)<0 OR upper(r)<=lower(r)), 'unexpected interval encoding');
  SELECT range_agg(int8range(lower(r)::bigint,upper(r)::bigint)),
    range_agg(int8range(lower(r)::bigint+1,upper(r)::bigint-1))
      FILTER(WHERE upper(r)-lower(r)>2)
    INTO covered,interior FROM unnest(original) r;
  SELECT lower(r),least(upper(r),lower(r)+batch,max_height) INTO lower_bound,limit_at
    FROM unnest(interior-bands) r WHERE lower(r)<max_height ORDER BY lower(r) LIMIT 1;
  IF lower_bound IS NULL THEN RETURN jsonb_build_object('examined',0,'expired',0); END IF;

  -- Never scan the whole chain. The first recent header ends this batch, even
  -- when a later timestamp is unexpectedly older. Missing coverage fails closed.
  SELECT count(*),coalesce(min(number) FILTER(WHERE timestamp>=cutoff),limit_at)
    INTO found_rows,stop_at FROM ponder_sync.blocks
    WHERE chain_id=network AND number>=lower_bound AND number<limit_at;
  PERFORM pg_temp.require(found_rows=limit_at-lower_bound, 'incomplete block range');
  IF lower_bound=stop_at THEN RETURN jsonb_build_object('examined',0,'expired',0); END IF;

  FOREACH ns IN ARRAY history LOOP
    EXECUTE format('INSERT INTO pins SELECT block_number,block_hash FROM %I.chain_block
      WHERE chain_id=$1 AND block_number>=$2 AND block_number<$3',ns)
      USING network,lower_bound,stop_at;
  END LOOP;
  INSERT INTO pins
    SELECT height,hash FROM jsonb_to_recordset(market) AS a(height bigint,hash text)
    UNION ALL SELECT block_number,block_hash FROM @app@.chain_checkpoint WHERE chain_id=network
    UNION ALL SELECT block_number,block_hash FROM @app@.canonical_event
      WHERE chain_id=network AND block_number>=lower_bound AND block_number<stop_at
    UNION ALL SELECT block_number,block_hash FROM @app@.transaction_candidate
      WHERE chain_id=network AND block_number>=lower_bound AND block_number<stop_at
    UNION ALL SELECT block_number,block_hash FROM ponder_sync.logs
      WHERE chain_id=network AND block_number>=lower_bound AND block_number<stop_at
    UNION ALL SELECT block_number,block_hash FROM ponder_sync.transactions
      WHERE chain_id=network AND block_number>=lower_bound AND block_number<stop_at
    UNION ALL SELECT block_number,block_hash FROM ponder_sync.transaction_receipts
      WHERE chain_id=network AND block_number>=lower_bound AND block_number<stop_at
    UNION ALL SELECT block_number,NULL FROM ponder_sync.rpc_request_results
      WHERE chain_id=network AND block_number>=lower_bound AND block_number<stop_at
    UNION ALL SELECT block_number,NULL FROM ponder_sync.traces
      WHERE chain_id=network AND block_number>=lower_bound AND block_number<stop_at
    UNION ALL SELECT block_number,NULL FROM ponder_sync.factory_addresses
      WHERE chain_id=network AND block_number>=lower_bound AND block_number<stop_at
    UNION ALL SELECT block_number,block_hash FROM yunipals_indexer_control.transaction_evidence
      WHERE chain_id=network AND block_number>=lower_bound AND block_number<stop_at
    UNION ALL SELECT block_number,block_hash FROM yunipals_indexer_control.receipt_job
      WHERE chain_id=network AND block_number>=lower_bound AND block_number<stop_at
    UNION ALL SELECT block_number,block_hash FROM yunipals_indexer_control.receipt_discovery WHERE chain_id=network
    UNION ALL SELECT block_number,block_hash FROM yunipals_indexer_control.chain_anchor
      WHERE chain_id=network AND block_number>=lower_bound AND block_number<stop_at
    UNION ALL SELECT witness_number,witness_hash FROM yunipals_indexer_control.chain_anchor
      WHERE chain_id=network AND witness_number>=lower_bound AND witness_number<stop_at
    UNION ALL SELECT head_number,head_hash FROM yunipals_indexer_control.chain_status WHERE chain_id=network
    UNION ALL SELECT witness_number,witness_hash FROM yunipals_indexer_control.chain_status WHERE chain_id=network
    UNION ALL SELECT finalized_number,finalized_hash FROM yunipals_indexer_control.chain_status WHERE chain_id=network
    UNION ALL SELECT (v->>'number')::bigint,v->>'hash' FROM yunipals_indexer_control.chain_status
      CROSS JOIN LATERAL jsonb_each(anchors) a(k,v) WHERE chain_id=network;
  -- Preserve the greatest height below every cross-chain recovery timestamp.
  -- Keeping the local maximum suffices even if a greater one exists elsewhere.
  INSERT INTO pins
    SELECT max(b.number),NULL FROM ponder_sync.blocks b CROSS JOIN (
      SELECT DISTINCT left(p.checkpoint,10)::bigint AS t FROM positions p JOIN positions q USING(source)
      WHERE q.chain_id=network AND p.chain_id<>network
    ) times WHERE b.chain_id=network AND b.number>=lower_bound AND b.number<stop_at
      AND b.timestamp<times.t GROUP BY times.t;
  PERFORM pg_temp.require(NOT EXISTS(
    SELECT FROM pins p JOIN ponder_sync.blocks b ON b.chain_id=network AND b.number=p.height
    WHERE p.height>=lower_bound AND p.height<stop_at AND p.hash<>b.hash
  ),'referenced hash mismatch');
  SELECT array_agg(b.number) INTO victims FROM ponder_sync.blocks b
    WHERE b.chain_id=network AND b.number>=lower_bound AND b.number<stop_at AND b.timestamp<cutoff
      AND NOT EXISTS (SELECT FROM pins p WHERE p.height=b.number);
  -- Sparse references remain readable but must not advertise continuous coverage.
  -- When advancing an edge, keep its header as a sparse pin instead of
  -- accumulating a singleton interval for every hourly batch.
  trim_from := lower_bound;
  IF NOT (lower_bound-1 <@ bands) AND EXISTS (
    SELECT FROM unnest(covered) r WHERE lower(r)=lower_bound-1
  ) THEN trim_from := lower_bound-1; END IF;
  SELECT range_agg(numrange(lower(r),upper(r),'[]')) INTO trimmed
    FROM unnest(covered-int8multirange(int8range(trim_from,stop_at))) r;
  PERFORM pg_temp.require(trimmed <@ original AND trimmed<>original,'invalid filter plan');
  IF apply_changes THEN
    UPDATE ponder_sync.intervals SET blocks=trimmed
      WHERE chain_id=network AND fragment_id=fragment AND blocks=original;
    PERFORM pg_temp.require(FOUND,'filter changed');
    DELETE FROM ponder_sync.blocks WHERE chain_id=network AND number=ANY(victims);
    GET DIAGNOSTICS affected=ROW_COUNT;
    PERFORM pg_temp.require(affected=coalesce(cardinality(victims),0),'expiry count mismatch');
  END IF;
  RETURN jsonb_build_object('examined',stop_at-lower_bound,'expired',coalesce(cardinality(victims),0));
END $$;
