-- Run separately with psql -v app=... on the reviewed release. Never run
-- CREATE INDEX CONCURRENTLY inside the pruning transaction.
\set ON_ERROR_STOP on
SET lock_timeout='1s';
CREATE INDEX CONCURRENTLY IF NOT EXISTS canonical_event_cache_height
  ON :"app".canonical_event(chain_id,block_number);
CREATE INDEX CONCURRENTLY IF NOT EXISTS transaction_evidence_cache_height
  ON yunipals_indexer_control.transaction_evidence(chain_id,block_number);
CREATE INDEX CONCURRENTLY IF NOT EXISTS chain_anchor_cache_height
  ON yunipals_indexer_control.chain_anchor(chain_id,block_number);
CREATE INDEX CONCURRENTLY IF NOT EXISTS chain_anchor_cache_witness
  ON yunipals_indexer_control.chain_anchor(chain_id,witness_number);
CREATE INDEX CONCURRENTLY IF NOT EXISTS receipt_job_cache_height
  ON yunipals_indexer_control.receipt_job(chain_id,block_number);
