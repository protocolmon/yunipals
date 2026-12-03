import { collectionSlugs, collections } from "../constants.js";

const chainIds = collectionSlugs.map((slug) => collections[slug].chainId);
const scopeChainCase = collectionSlugs
  .map((slug) => `WHEN '${slug}' THEN ${collections[slug].chainId}`)
  .join(" ");

// Name display may fall back across chains for the same address. This does not
// change the holdings scope or ENS forward resolution used to select a wallet.
export function verifiedEnsJoin(ownerSql: string, scopeSql: string) {
  const preferredChains = `CASE
    WHEN ${scopeSql}='base' THEN ARRAY[${collections.base.chainId},${collections.ethereum.chainId}]
    WHEN ${scopeSql}='all' THEN ARRAY[${chainIds.join(",")}]
    ELSE ARRAY(SELECT CASE selected.slug ${scopeChainCase} END
      FROM unnest(string_to_array(${scopeSql}, '+')) selected(slug)) END`;
  return `LEFT JOIN LATERAL (
    SELECT identity.name FROM metadata.ens_identity identity
    WHERE identity.address=${ownerSql} AND identity.verified
      AND identity.chain_id = ANY(${preferredChains})
    ORDER BY array_position(${preferredChains}, identity.chain_id) LIMIT 1
  ) selected_ens ON true`;
}
