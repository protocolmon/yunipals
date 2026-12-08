import assert from "node:assert/strict";
import test from "node:test";
import {
  encodeAbiParameters,
  encodeFunctionData,
  encodePacked,
  parseAbi,
  parseAbiParameters,
  zeroHash,
  type Address,
  type Hex
} from "viem";

import { walletTransactionMatches } from "./walletTransactionIntent";
import { portalTransactionMatches } from "./portalTransactionIntent";

const owner: Address = "0x1111111111111111111111111111111111111111";
const target: Address = "0x2222222222222222222222222222222222222222";
const manager = "0xdb9b1e94b5b69df7e401ddbede43491141047db3";
const intent = {
  chainId: 8453,
  wallet: owner,
  to: target,
  data: "0x1234",
  value: "0"
};
const abi = parseAbi([
  "function redeemDelegations(bytes[] permissionContexts, bytes32[] modes, bytes[] executionCallDatas)"
]);
const contextAbi = parseAbiParameters(
  "(address delegate,address delegator,bytes32 authority,(address enforcer,bytes terms,bytes args)[] caveats,uint256 salt,bytes signature)[]"
);
const emptyContext = encodeAbiParameters(contextAbi, [[]]);
const call = encodePacked(
  ["address", "uint256", "bytes"],
  [target, 0n, "0x1234"]
);
function wrapped(
  contexts: Hex[] = [emptyContext],
  modes: Hex[] = [zeroHash],
  calls: Hex[] = [call]
) {
  return {
    from: owner,
    to: manager,
    value: 0n,
    input: encodeFunctionData({
      abi,
      functionName: "redeemDelegations",
      args: [contexts, modes, calls]
    })
  };
}

test("shared matcher preserves direct and protected portal and wrap calls", () => {
  const direct = { from: owner, to: target, value: 0n, input: "0x1234" };
  for (const match of [walletTransactionMatches, portalTransactionMatches]) {
    assert.equal(match(intent, direct), true);
    assert.equal(match(intent, wrapped()), true);
    assert.equal(match({ ...intent, value: "1" }, direct), false);
    assert.equal(match(intent, { ...direct, from: target }), false);
  }
});
test("protected calls reject extra executions, permissive modes and malformed envelopes", () => {
  for (const tx of [
    wrapped([], [], []),
    wrapped([emptyContext, emptyContext], [zeroHash, zeroHash], [call, call]),
    wrapped([emptyContext], [zeroHash], [call, call]),
    wrapped([emptyContext], [`0x01${"00".repeat(31)}`], [call]),
    wrapped([emptyContext], [`0x0001${"00".repeat(30)}`], [call]),
    wrapped(["0x1234"]),
    wrapped([emptyContext], [zeroHash], [`${call}00`]),
    { ...wrapped(), input: "0x1234" },
    { ...wrapped(), input: `0x${"00".repeat(32769)}` },
    { ...wrapped(), to: target },
    { ...wrapped(), from: target },
    { ...wrapped(), value: 1n }
  ])
    assert.equal(walletTransactionMatches(intent, tx), false);
  assert.equal(
    walletTransactionMatches({ ...intent, chainId: 1 }, wrapped()),
    false
  );
  assert.equal(
    walletTransactionMatches({ ...intent, value: "1" }, wrapped()),
    false
  );
  assert.equal(
    walletTransactionMatches({ ...intent, data: "0x5678" }, wrapped()),
    false
  );
});
test("protected calls must execute as the reviewed owner even when sent by that owner", () => {
  const context = (delegator: Address) =>
    encodeAbiParameters(contextAbi, [
      [
        {
          delegate: owner,
          delegator,
          authority: zeroHash,
          caveats: [],
          salt: 0n,
          signature: "0x"
        }
      ]
    ]);
  assert.equal(
    walletTransactionMatches(intent, wrapped([context(owner)])),
    true
  );
  assert.equal(
    walletTransactionMatches(intent, wrapped([context(target)])),
    false
  );
});
