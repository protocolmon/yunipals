SELECT pg_temp.require(EXISTS(
  SELECT FROM active JOIN yunipals_cache_rollback.state USING(id,physical_schema,epoch)
  JOIN pg_class c ON c.oid=original JOIN pg_class n ON n.oid=replacement
  WHERE c.oid='yunipals_cache_rollback.blocks'::regclass AND n.oid='ponder_sync.blocks'::regclass
    AND c.relfilenode=original_file AND n.relfilenode=replacement_file
    AND c.relowner=n.relowner AND pg_temp.rights(c.oid)=pg_temp.rights(n.oid)
    AND EXISTS (SELECT FROM pg_trigger WHERE tgrelid=c.oid AND tgname='frozen' AND tgenabled='O')
  ),'rollback identity or release changed');

-- Supported post-switch changes are appended headers and growing intervals.
-- Reject historical refills, missing or rewritten headers and changed filters.
CREATE TEMP VIEW boundaries AS
SELECT chain_id, highest, blocks, trimmed, fragment_id
FROM yunipals_cache_rollback.filters WHERE left(fragment_id,6)='block_';
SELECT pg_temp.require(NOT EXISTS (
  SELECT FROM yunipals_cache_rollback.filters f FULL JOIN ponder_sync.intervals i
    USING(chain_id,fragment_id) WHERE f.trimmed IS NULL OR i.blocks IS NULL OR NOT f.trimmed <@ i.blocks
  ),'filter identity or coverage regressed');

SELECT pg_temp.require(NOT EXISTS (
  SELECT FROM yunipals_cache_rollback.retained k FULL JOIN
    (SELECT b.chain_id,b.number,sha256(record_send(b)) digest
     FROM ponder_sync.blocks b LEFT JOIN boundaries p USING(chain_id)
     WHERE b.number<=p.highest OR p.highest IS NULL OFFSET 0) t USING(chain_id,number)
  WHERE k.digest IS DISTINCT FROM t.digest
  ),'historical headers changed since switch');

CREATE TEMP TABLE additions AS
SELECT b.* FROM boundaries p CROSS JOIN LATERAL (
  SELECT * FROM ponder_sync.blocks x WHERE x.chain_id=p.chain_id AND x.number>p.highest OFFSET 0
) b;
CREATE INDEX ON additions(chain_id,number);

SELECT pg_temp.require(NOT EXISTS (
  SELECT FROM boundaries p JOIN ponder_sync.intervals i USING(chain_id,fragment_id),
    LATERAL unnest(i.blocks) r
  WHERE NOT lower_inc(r) OR NOT upper_inc(r) OR lower(r)<>trunc(lower(r)) OR
    upper(r)<>trunc(upper(r)) OR lower(r)<0 OR upper(r)<=lower(r)),
  'unexpected interval encoding after switch');

-- Convert to integer ranges BEFORE subtraction. A numeric range difference
-- can leave an open lower bound at the old end+1 marker.
WITH delta AS (
  SELECT chain_id,p.highest,
    (SELECT range_agg(int8range(lower(r)::bigint,upper(r)::bigint)) FROM unnest(i.blocks) r) -
    (SELECT range_agg(int8range(lower(r)::bigint,upper(r)::bigint)) FROM unnest(p.trimmed) r) added
  FROM boundaries p JOIN ponder_sync.intervals i USING(chain_id,fragment_id)
)
SELECT pg_temp.require(NOT EXISTS (
  SELECT FROM delta d CROSS JOIN LATERAL unnest(d.added) r
  WHERE lower(r)<=highest OR upper(r)-lower(r)<>(
    SELECT count(*) FROM additions b WHERE b.chain_id=d.chain_id AND b.number <@ r)
  ),'historical interval changed or new range incomplete');
