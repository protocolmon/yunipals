LOCK TABLE ponder_sync.blocks, ponder_sync.intervals IN ACCESS EXCLUSIVE MODE NOWAIT;
ALTER TABLE ponder_sync.blocks SET SCHEMA yunipals_cache_rollback;
ALTER TABLE yunipals_cache_rollback.replacement SET SCHEMA ponder_sync;
ALTER TABLE ponder_sync.replacement RENAME TO blocks;
ALTER TABLE ponder_sync.blocks RENAME CONSTRAINT replacement_pkey TO blocks_pkey;
UPDATE ponder_sync.intervals i SET blocks=f.trimmed
FROM yunipals_cache_rollback.filters f
WHERE i.fragment_id=f.fragment_id AND left(i.fragment_id,6)='block_';

-- Also guard against a prepared statement still pointing at the old OID.
CREATE FUNCTION yunipals_cache_rollback.frozen() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'cache: rollback table is frozen';
END $$;
CREATE TRIGGER frozen BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE
ON yunipals_cache_rollback.blocks FOR EACH STATEMENT
EXECUTE FUNCTION yunipals_cache_rollback.frozen();

SELECT pg_temp.require(NOT EXISTS (
  SELECT FROM ponder_sync.intervals i FULL JOIN yunipals_cache_rollback.filters f
    USING(chain_id,fragment_id) WHERE i.blocks IS DISTINCT FROM f.trimmed
  ) AND (SELECT replacement='ponder_sync.blocks'::regclass AND original='yunipals_cache_rollback.blocks'::regclass
    FROM yunipals_cache_rollback.state), 'switch verification failed');
