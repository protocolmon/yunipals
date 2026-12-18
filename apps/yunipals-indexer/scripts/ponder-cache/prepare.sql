SELECT pg_temp.require(to_regnamespace('yunipals_cache_rollback') IS NULL,
  'resolve the previous rollback copy first');

CREATE TEMP TABLE positions (source text, chain_id bigint, checkpoint text
  CHECK (checkpoint ~ '^[0-9]{75}$') NOT NULL);
CREATE TEMP TABLE refs (chain_id bigint, height bigint, hash text, journal boolean);

DO $$
DECLARE
  app text := current_setting('cache.app');
  ns text;
  relation text;
BEGIN
  -- Use pg_class so a missing privilege fails the operation rather than
  -- hiding an old release from the inventory.
  FOR ns IN SELECT n.nspname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE c.relname='_ponder_checkpoint' AND c.relkind='r'
  LOOP
    EXECUTE format('INSERT INTO positions
      SELECT %L,chain_id,unnest(ARRAY[safe_checkpoint,finalized_checkpoint,latest_checkpoint])
      FROM %I._ponder_checkpoint',ns,ns);
    IF ns=app OR to_regclass(format('%I.chain_block',ns)) IS NOT NULL THEN
      EXECUTE format('INSERT INTO refs SELECT chain_id,block_number,block_hash,false FROM %I.chain_block',ns);
    END IF;
  END LOOP;
  FOREACH relation IN ARRAY ARRAY['chain_checkpoint','canonical_event','transaction_candidate'] LOOP
    EXECUTE format('INSERT INTO refs SELECT chain_id,block_number,block_hash,%L FROM %I.%I',
      relation='canonical_event',app,relation);
  END LOOP;
END $$;

INSERT INTO refs
SELECT chain_id,block_number,block_hash,true FROM ponder_sync.logs
UNION ALL SELECT chain_id,block_number,block_hash,true FROM ponder_sync.transactions
UNION ALL SELECT chain_id,block_number,block_hash,true FROM ponder_sync.transaction_receipts
UNION ALL SELECT chain_id,block_number,NULL,false FROM ponder_sync.rpc_request_results
UNION ALL SELECT chain_id,block_number,NULL,false FROM ponder_sync.traces
UNION ALL SELECT chain_id,block_number,NULL,false FROM ponder_sync.factory_addresses
UNION ALL SELECT chain_id,block_number,block_hash,false FROM yunipals_indexer_control.transaction_evidence
UNION ALL SELECT chain_id,block_number,block_hash,false FROM yunipals_indexer_control.receipt_job
UNION ALL SELECT chain_id,block_number,block_hash,false FROM yunipals_indexer_control.receipt_discovery
UNION ALL SELECT chain_id,block_number,block_hash,false FROM yunipals_indexer_control.chain_anchor
UNION ALL SELECT chain_id,witness_number,witness_hash,false FROM yunipals_indexer_control.chain_anchor
UNION ALL SELECT chain_id,head_number,head_hash,false FROM yunipals_indexer_control.chain_status
UNION ALL SELECT chain_id,witness_number,witness_hash,false FROM yunipals_indexer_control.chain_status
UNION ALL SELECT chain_id,finalized_number,finalized_hash,false FROM yunipals_indexer_control.chain_status
UNION ALL SELECT chain_id,(v->>'number')::bigint,v->>'hash',false
  FROM yunipals_indexer_control.chain_status CROSS JOIN LATERAL jsonb_each(anchors) a(k,v)
UNION ALL SELECT chain_id,height,hash,false FROM market_refs;

CREATE TEMP TABLE pins AS
SELECT chain_id,height,min(hash) lo,max(hash) hi,bool_or(journal) journal
FROM refs WHERE height IS NOT NULL GROUP BY chain_id,height;
DROP TABLE refs;
CREATE UNIQUE INDEX ON pins(chain_id,height);
ANALYZE pins;

-- Ponder 0.17.5 writes inclusive numeric ranges [first,last+1]. Convert
-- them to half-open integer ranges before counting or subtracting heights.
SELECT pg_temp.require(NOT EXISTS (
  SELECT FROM ponder_sync.intervals WHERE left(fragment_id,4)<>'log_'
    AND fragment_id<>'block_'||chain_id||'_1_0'), 'unsupported filter type');
CREATE TEMP TABLE spans AS
SELECT chain_id, r FROM ponder_sync.intervals, LATERAL unnest(blocks) r
WHERE fragment_id='block_'||chain_id||'_1_0';
SELECT pg_temp.require(NOT EXISTS (SELECT FROM spans WHERE
  NOT lower_inc(r) OR NOT upper_inc(r) OR lower(r)<>trunc(lower(r)) OR
  upper(r)<>trunc(upper(r)) OR lower(r)<0 OR upper(r)<=lower(r)),
  'unexpected block interval encoding');

CREATE TEMP TABLE policy AS
WITH checkpoints AS (
  SELECT chain_id,range_agg(int8range(n-4096,n+4097)) bands
  FROM (SELECT chain_id,substr(checkpoint,27,16)::bigint n FROM positions) p GROUP BY chain_id
), ranges AS (
  SELECT chain_id,range_agg(int8range(lower(r)::bigint,upper(r)::bigint)) covered,
    range_agg(int8range(lower(r)::bigint+1,upper(r)::bigint-1))
      FILTER(WHERE upper(r)-lower(r)>2) interior,
    sum(upper(r)-lower(r)) expected
  FROM spans GROUP BY chain_id
)
SELECT *, floor(extract(epoch FROM transaction_timestamp()))::bigint-14*86400 cutoff,
  ARRAY(SELECT DISTINCT left(p.checkpoint,10)::bigint AS t FROM positions p
    JOIN positions q USING(source)
    WHERE q.chain_id=ranges.chain_id AND p.chain_id<>q.chain_id ORDER BY t) times
FROM ranges JOIN checkpoints USING(chain_id);

SELECT pg_temp.require(
  (SELECT array_agg(chain_id ORDER BY chain_id) FROM policy)=ARRAY[1,56,137,8453]::bigint[]
  AND (SELECT count(*) FROM ponder_sync.intervals WHERE left(fragment_id,6)='block_')=4
  AND (SELECT count(DISTINCT chain_id) FROM positions WHERE source=current_setting('cache.app'))=4
  AND NOT EXISTS (SELECT FROM positions WHERE chain_id NOT IN (SELECT chain_id FROM policy)),
  'incomplete checkpoint or chain coverage');
ANALYZE policy;

CREATE TEMP VIEW classified AS
SELECT b AS header,b.chain_id,b.number,b.timestamp,p.cutoff,
  b.number <@ p.covered AS covered, r.journal,
  r.lo<>b.hash OR r.hi<>b.hash AS mismatch,
  (b.timestamp>=p.cutoff OR r.height IS NOT NULL OR b.number <@ p.bands
    OR NOT coalesce(b.number <@ p.interior,false)) AS keep,
  width_bucket(b.timestamp,p.times) AS bucket
FROM ponder_sync.blocks b LEFT JOIN policy p USING(chain_id)
LEFT JOIN pins r ON r.chain_id=b.chain_id AND r.height=b.number;

-- Each bucket ends immediately before a recovery timestamp. The largest
-- height below every timestamp must be identical before and after retention.
CREATE TEMP TABLE inventory AS
SELECT chain_id,bucket,count(*) total,count(*) FILTER(WHERE keep) retained,
  count(*) FILTER(WHERE covered) covered,count(*) FILTER(WHERE journal) journal,
  count(*) FILTER(WHERE mismatch) mismatches,
  min(number) FILTER(WHERE timestamp>=cutoff) first_recent,
  max(number) FILTER(WHERE timestamp<cutoff) last_old,
  max(number) highest,max(number) FILTER(WHERE keep) kept_highest,
  sum(pg_column_size(header)+4) FILTER(WHERE keep) retained_bytes
FROM classified GROUP BY chain_id,bucket;

CREATE TEMP TABLE summary AS
SELECT chain_id,sum(total) total,sum(retained) retained,sum(covered) covered,
  min(first_recent) first_recent,max(last_old) last_old,max(highest) highest,
  sum(retained_bytes) retained_bytes FROM inventory GROUP BY chain_id;
SELECT pg_temp.require(NOT EXISTS(
  SELECT FROM summary s FULL JOIN policy p USING(chain_id)
  WHERE s.covered IS DISTINCT FROM p.expected OR s.first_recent IS NULL
    OR s.last_old>=s.first_recent OR s.highest IS NULL OR p.chain_id IS NULL),
  'incomplete block ranges or inconsistent timestamps');
SELECT pg_temp.require((SELECT sum(mismatches)=0 AND sum(journal)=(SELECT count(*) FROM pins WHERE journal)
  FROM inventory),'referenced hash mismatch or missing journal header');
SELECT pg_temp.require(NOT EXISTS(
  SELECT FROM inventory i JOIN policy p USING(chain_id)
  WHERE i.bucket<cardinality(p.times) AND highest IS DISTINCT FROM kept_highest),
  'recovery position would change');
