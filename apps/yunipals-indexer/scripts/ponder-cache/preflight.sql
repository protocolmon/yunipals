-- Only support the unified Ponder layout. Stop on schema drift instead of
-- silently omitting a grant, dependency, or a chain's checkpoint history.
CREATE FUNCTION pg_temp.require(ok boolean, reason text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF ok IS NOT TRUE THEN RAISE EXCEPTION 'cache: %', reason; END IF;
END $$;

SELECT pg_temp.require(pg_try_advisory_xact_lock(hashtext('yunipals.ponder-cache')),
  'another cache maintenance transaction is active');

CREATE TEMP TABLE active AS
SELECT r.id, r.physical_schema, a.epoch
FROM yunipals_indexer_control.active_release a
JOIN yunipals_indexer_control.release r ON a.release_id=r.id
WHERE a.name='main' AND r.physical_schema=current_setting('cache.app');
SELECT pg_temp.require((SELECT count(*)=1 FROM active), 'active release mismatch');

CREATE FUNCTION pg_temp.rights(relation regclass) RETURNS jsonb
LANGUAGE sql STABLE AS $$
  SELECT jsonb_agg(to_jsonb(g) ORDER BY grantee,privilege_type) FROM pg_class c,
    LATERAL aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) g WHERE c.oid=relation
$$;
