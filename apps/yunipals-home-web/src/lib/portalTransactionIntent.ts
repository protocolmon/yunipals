import {
  decodeAbiParameters,
  decodeFunctionData,
  encodePacked,
  parseAbi,
  parseAbiParameters,
  zeroHash,
  type Address,
  type Hex
} from "viem";

// MetaMask DelegationManager v1.3, shared deployment on Base:
// https://docs.metamask.com/smart-accounts-kit/changelog/1.7.0
const delegationManager = "0xdb9b1e94b5b69df7e401ddbede43491141047db3";
const redemptionAbi = parseAbi([
  "function redeemDelegations(bytes[] permissionContexts, bytes32[] modes, bytes[] executionCallDatas)"
]);
const delegationsAbi = parseAbiParameters(
  "(address delegate,address delegator,bytes32 authority,(address enforcer,bytes terms,bytes args)[] caveats,uint256 salt,bytes signature)[]"
);

type Intent = {
  chainId: number;
  wallet: string;
  to: string;
  data: string;
  value: string;
};
type Transaction = {
  from: string;
  to: string | null;
  input: string;
  value: bigint;
};

/** Match the requested call, including MetaMask's single-call smart account
 * wrapper. The caller must separately verify receipt success and indexed events.
 * Unknown wrappers, batches and modes that allow a failed inner call are rejected.
 */
export function portalTransactionMatches(intent: Intent, tx: Transaction) {
  if (tx.from.toLowerCase() !== intent.wallet.toLowerCase()) return false;
  if (
    tx.to?.toLowerCase() === intent.to.toLowerCase() &&
    tx.input.toLowerCase() === intent.data.toLowerCase() &&
    tx.value.toString() === intent.value
  )
    return true;
  if (
    intent.chainId !== 8453 ||
    tx.to?.toLowerCase() !== delegationManager ||
    tx.value !== 0n ||
    tx.input.length > 65538
  )
    return false;
  try {
    const {
      args: [contexts, modes, calls]
    } = decodeFunctionData({
      abi: redemptionAbi,
      data: tx.input as Hex
    });
    if (
      contexts.length !== 1 ||
      modes.length !== 1 ||
      calls.length !== 1 ||
      modes[0] !== zeroHash
    )
      return false;
    // DelegationManager executes on the root delegator (or the sender for an
    // empty delegation chain). Never accept the same call from another account.
    const [delegations] = decodeAbiParameters(delegationsAbi, contexts[0]);
    const executor = delegations.at(-1)?.delegator ?? tx.from;
    if (executor.toLowerCase() !== intent.wallet.toLowerCase()) return false;
    return (
      calls[0].toLowerCase() ===
      encodePacked(
        ["address", "uint256", "bytes"],
        [intent.to as Address, BigInt(intent.value), intent.data as Hex]
      ).toLowerCase()
    );
  } catch {
    return false;
  }
}
