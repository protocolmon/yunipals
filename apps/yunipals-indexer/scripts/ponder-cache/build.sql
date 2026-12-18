-- Everything through the switch runs in one transaction. Stopped writers and
-- SHARE locks keep the three sequential scans on exactly the same input.
CREATE SCHEMA yunipals_cache_rollback;
REVOKE ALL ON SCHEMA yunipals_cache_rollback FROM PUBLIC;

CREATE TABLE yunipals_cache_rollback.retained AS
SELECT chain_id, number, sha256(record_send(header)) digest
FROM classified WHERE keep;
CREATE TABLE yunipals_cache_rollback.replacement
  (LIKE ponder_sync.blocks INCLUDING ALL EXCLUDING INDEXES);
INSERT INTO yunipals_cache_rollback.replacement SELECT (header).* FROM classified WHERE keep;
DROP VIEW classified;
ALTER TABLE yunipals_cache_rollback.replacement
  ADD CONSTRAINT replacement_pkey PRIMARY KEY(chain_id,number);
ANALYZE yunipals_cache_rollback.replacement;
ANALYZE yunipals_cache_rollback.retained;

-- Large joins use only keys and digests, never a hash table of full headers.
SELECT pg_temp.require(NOT EXISTS (
  SELECT FROM yunipals_cache_rollback.retained k FULL JOIN
    (SELECT chain_id,number,sha256(record_send(b)) digest
     FROM yunipals_cache_rollback.replacement b OFFSET 0) t USING(chain_id,number)
  WHERE k.digest IS DISTINCT FROM t.digest
  ),'retained headers differ');

CREATE TABLE yunipals_cache_rollback.state AS
SELECT a.*,c.oid original,c.relfilenode original_file,
  n.oid replacement,n.relfilenode replacement_file
FROM active a,pg_class c,pg_class n
WHERE c.oid='ponder_sync.blocks'::regclass
  AND n.oid='yunipals_cache_rollback.replacement'::regclass;
CREATE TABLE yunipals_cache_rollback.filters AS
SELECT i.*,s.highest,
  CASE WHEN left(i.fragment_id,4)='log_' THEN i.blocks ELSE
    (SELECT range_agg(numrange(lower(span),upper(span),'[]'))
     FROM unnest(p.covered * (p.bands + int8multirange(int8range(s.first_recent,NULL)))) span)
  END AS trimmed
FROM ponder_sync.intervals i JOIN policy p USING(chain_id) JOIN summary s USING(chain_id);

SELECT pg_temp.require(
  (SELECT count(*) FROM yunipals_cache_rollback.filters)=(SELECT count(*) FROM ponder_sync.intervals)
  AND NOT EXISTS (SELECT FROM yunipals_cache_rollback.filters
    WHERE trimmed IS NULL OR NOT trimmed <@ blocks),
  'filter selection failed');

-- Check the encoded filters against actual retained keys, independently
-- of the selection predicate. A sparse pin must never advertise a cache hit.
WITH advertised AS (
  SELECT chain_id,range_agg(int8range(lower(r)::bigint,upper(r)::bigint)) covered,
    sum(upper(r)-lower(r)) expected
  FROM yunipals_cache_rollback.filters, LATERAL unnest(trimmed) r
  WHERE left(fragment_id,6)='block_' GROUP BY chain_id
)
SELECT pg_temp.require(NOT EXISTS (
  SELECT FROM advertised a LEFT JOIN yunipals_cache_rollback.retained k
    ON a.chain_id=k.chain_id AND k.number <@ a.covered
    GROUP BY a.chain_id,a.expected HAVING count(k.number)<>a.expected
  ),'incomplete replacement coverage');

-- Reject nonstandard grants. Default privileges on a freshly created table
-- must not introduce access that was absent on the original.
DO $$
DECLARE grant_row record;
BEGIN
  EXECUTE format('ALTER TABLE yunipals_cache_rollback.replacement OWNER TO %I',
    (SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid='ponder_sync.blocks'::regclass));
  FOR grant_row IN SELECT g.* FROM pg_class c CROSS JOIN LATERAL aclexplode(c.relacl) g
    WHERE c.oid='ponder_sync.blocks'::regclass AND g.grantee<>c.relowner
  LOOP
    PERFORM pg_temp.require(NOT grant_row.is_grantable AND grant_row.grantee<>0,
      'unsupported blocks grant');
    EXECUTE format('GRANT %s ON yunipals_cache_rollback.replacement TO %I',
      grant_row.privilege_type,pg_get_userbyid(grant_row.grantee));
  END LOOP;
END $$;
SELECT pg_temp.require(pg_temp.rights('ponder_sync.blocks')=
  pg_temp.rights('yunipals_cache_rollback.replacement'), 'blocks grant mismatch');
