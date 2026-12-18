LOCK TABLE ponder_sync.blocks, ponder_sync.intervals IN ACCESS EXCLUSIVE MODE NOWAIT;
DROP TRIGGER frozen ON yunipals_cache_rollback.blocks;
INSERT INTO yunipals_cache_rollback.blocks SELECT * FROM additions;
SELECT pg_temp.require(NOT EXISTS(
  SELECT FROM additions a WHERE NOT EXISTS(
    SELECT FROM yunipals_cache_rollback.blocks b WHERE (b.chain_id,b.number)=(a.chain_id,a.number)
    AND record_send(b)=record_send(a))), 'new headers were not preserved');

-- Merge only block ranges. Keep all current log progress and checkpoints.
UPDATE ponder_sync.intervals i SET blocks=i.blocks+p.blocks
FROM boundaries p WHERE i.fragment_id=p.fragment_id AND i.chain_id=p.chain_id;
ALTER TABLE ponder_sync.blocks RENAME TO replacement;
ALTER TABLE ponder_sync.replacement RENAME CONSTRAINT blocks_pkey TO replacement_pkey;
ALTER TABLE yunipals_cache_rollback.blocks SET SCHEMA ponder_sync;
SELECT pg_temp.require((SELECT original='ponder_sync.blocks'::regclass
  FROM yunipals_cache_rollback.state) AND NOT EXISTS (
  SELECT FROM yunipals_cache_rollback.filters f JOIN ponder_sync.intervals i USING(chain_id,fragment_id)
  WHERE NOT f.blocks <@ i.blocks), 'rollback verification failed');
DROP TABLE ponder_sync.replacement RESTRICT;
