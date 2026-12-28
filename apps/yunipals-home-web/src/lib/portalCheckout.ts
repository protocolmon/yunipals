import { erc20Abi, parseAbi, type Address, type PublicClient } from "viem";
import {
  portalCollectionAbi,
  portalGradingAbi,
  portalRegistryAbi
} from "@protopals/yunipals-market-core/portalAbi";
import {
  portalDeploymentMatches,
  type ActivePortalStatus,
  type PortalQuote
} from "./portals";

const chainAbi = parseAbi(["function getChainId() view returns (uint256)"]);

// The indexer supplies candidate addresses. Verify the entire path from the
// locally pinned grading proxy and read the payer's balance in one snapshot.
export function checkoutCalls(
  client: PublicClient,
  status: ActivePortalStatus | PortalQuote
) {
  const address = client.chain?.contracts?.multicall3?.address;
  if (!address || !portalDeploymentMatches(status))
    throw new Error("Portal payments are being prepared.");
  const { deployment } = status;
  const grading = {
    address: deployment.grading as Address,
    abi: portalGradingAbi
  };
  return [
    { address, abi: chainAbi, functionName: "getChainId" },
    { ...grading, functionName: "registry" },
    { ...grading, functionName: "usdc" },
    { ...grading, functionName: "portalEconomicsVersion" },
    {
      address: deployment.registry as Address,
      abi: portalRegistryAbi,
      functionName: "collection"
    },
    {
      address: deployment.collection as Address,
      abi: portalCollectionAbi,
      functionName: "claimController"
    }
  ] as const;
}

export function verifyCheckout(
  { deployment }: ActivePortalStatus | PortalQuote,
  [chain, registry, token, version, collection, controller]: readonly unknown[]
) {
  if (
    chain !== BigInt(deployment.chainId) ||
    !sameAddress(registry, deployment.registry) ||
    !sameAddress(token, deployment.usdc) ||
    version !== 2n ||
    !sameAddress(collection, deployment.collection) ||
    !sameAddress(controller, deployment.grading)
  )
    throw new Error("Portal configuration changed. Please refresh.");
}

function sameAddress(value: unknown, expected: string) {
  return (
    typeof value === "string" && value.toLowerCase() === expected.toLowerCase()
  );
}

export async function readPortalCheckout(
  client: PublicClient,
  quote: PortalQuote,
  payer: Address
) {
  const checks = checkoutCalls(client, quote);
  const results = await client.multicall({
    allowFailure: false,
    contracts: [
      ...checks,
      {
        address: quote.deployment.usdc as Address,
        abi: erc20Abi,
        functionName: "balanceOf",
        args: [payer]
      }
    ]
  });
  verifyCheckout(quote, results);
  return results[checks.length];
}
