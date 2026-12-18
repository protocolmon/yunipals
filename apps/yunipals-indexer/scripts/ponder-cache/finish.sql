-- The caller has either restored the original or explicitly released it.
DROP VIEW boundaries;
DROP TABLE yunipals_cache_rollback.filters, yunipals_cache_rollback.retained,
  yunipals_cache_rollback.state RESTRICT;
DROP FUNCTION yunipals_cache_rollback.frozen() RESTRICT;
DROP SCHEMA yunipals_cache_rollback RESTRICT;
