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

SELECT pg_temp.require(NOT EXISTS(SELECT FROM pg_trigger
  WHERE tgrelid='ponder_sync.intervals'::regclass AND NOT tgisinternal),
  'unsupported interval triggers');
SELECT pg_temp.require(EXISTS (SELECT 1
FROM pg_class c
WHERE c.oid='ponder_sync.blocks'::regclass
  AND c.relkind='r' AND c.relpersistence='p' AND NOT c.relispartition
  AND NOT c.relrowsecurity AND NOT EXISTS (SELECT FROM pg_trigger WHERE tgrelid=c.oid)
  AND NOT EXISTS (SELECT FROM pg_rewrite WHERE ev_class=c.oid)
  AND NOT EXISTS (SELECT FROM pg_constraint WHERE confrelid=c.oid)
  AND NOT c.relhassubclass AND c.relreplident='d'
  AND c.reltablespace=0 AND NOT EXISTS (SELECT FROM pg_inherits WHERE inhrelid=c.oid)
  AND (SELECT array_agg(attname ORDER BY attname) FROM pg_attribute
    WHERE attrelid=c.oid AND attnum>0 AND NOT attisdropped) =
    ARRAY['base_fee_per_gas','chain_id','difficulty','extra_data','gas_limit','gas_used',
      'hash','logs_bloom','miner','mix_hash','nonce','number','parent_hash','receipts_root',
      'sha3_uncles','size','state_root','timestamp','total_difficulty','transactions_root']::name[]
  AND NOT EXISTS (SELECT FROM pg_attribute WHERE attrelid=c.oid
    AND (attacl IS NOT NULL OR atthasdef OR attidentity<>'' OR attgenerated<>''))
  AND NOT EXISTS (SELECT FROM pg_depend WHERE deptype='n' AND
    ((refclassid='pg_class'::regclass AND refobjid=c.oid) OR
     (refclassid='pg_type'::regclass AND refobjid=c.reltype)))
  AND NOT EXISTS (SELECT FROM pg_publication_tables
    WHERE schemaname='ponder_sync' AND tablename='blocks')
  AND (SELECT count(*) FROM pg_index WHERE indrelid=c.oid)=1
  AND (SELECT count(*) FROM pg_constraint WHERE conrelid=c.oid)=1
  AND EXISTS (SELECT FROM pg_constraint WHERE conrelid=c.oid
    AND conname='blocks_pkey' AND pg_get_constraintdef(oid)='PRIMARY KEY (chain_id, number)')), 'unsupported blocks layout or dependencies');

CREATE FUNCTION pg_temp.rights(relation regclass) RETURNS jsonb
LANGUAGE sql STABLE AS $$
  SELECT jsonb_agg(to_jsonb(g) ORDER BY grantee,privilege_type) FROM pg_class c,
    LATERAL aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) g WHERE c.oid=relation
$$;
