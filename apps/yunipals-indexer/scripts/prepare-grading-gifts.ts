/** Prepare unsigned deployment and admin calls. Never signs or broadcasts. */
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  createPublicClient,
  http,
  encodeDeployData,
  encodeFunctionData,
  getContractAddress,
  parseAbi,
  keccak256,
  zeroAddress,
  type Abi,
  type Address,
  type Hex
} from "viem";
import { z } from "zod";
const address = z
  .string()
  .regex(/^0x[0-9a-fA-F]{40}$/)
  .transform((v) => v as Address);
const spec = z
  .object({
    chainId: z.number().int().positive(),
    deployer: address,
    admin: address,
    cards: address,
    grading: address,
    expectedCardsImplementation: address,
    expectedGradingImplementation: address,
    nonce: z.number().int().nonnegative(),
    kindId: z.string().regex(/^[1-9][0-9]*$/),
    cardMetadataBase: z
      .string()
      .url()
      .refine((v) => v.startsWith("https://") && v.endsWith("/")),
    giftMetadataBase: z
      .string()
      .url()
      .refine((v) => v.startsWith("https://") && v.endsWith("/"))
  })
  .strict();
const [inputFile, outputFile] = process.argv.slice(2);
if (!inputFile || !outputFile || !process.env.GIFTS_UPGRADE_RPC_URL)
  throw new Error(
    "Usage: GIFTS_UPGRADE_RPC_URL=… tsx scripts/prepare-grading-gifts.ts spec.json unsigned.json"
  );
const input = spec.parse(JSON.parse(await readFile(inputFile, "utf8")));
const client = createPublicClient({
  transport: http(process.env.GIFTS_UPGRADE_RPC_URL)
});
if (
  (await client.getChainId()) !== input.chainId ||
  (await client.getTransactionCount({
    address: input.deployer,
    blockTag: "pending"
  })) !== input.nonce
)
  throw new Error("Chain or deployment nonce changed.");
// Derive instead of relying on a copied constant.
const derivedSlot =
  `0x${(BigInt(keccak256(new TextEncoder().encode("eip1967.proxy.implementation"))) - 1n).toString(16).padStart(64, "0")}` as Hex;
const bindAbi = parseAbi([
  "function cards() view returns (address)",
  "function registry() view returns (address)",
  "function usdc() view returns (address)",
  "function hasRole(bytes32,address) view returns (bool)",
  "function admissionsPaused() view returns(bool)",
  "function requestCount() view returns(uint256)",
  "function gradingRegistry() view returns(address)",
  "function upgradeToAndCall(address,bytes) payable",
  "function bindPromoRegistry(address)",
  "function configureRandomAdmission(address)",
  "function bindIssuer(address)",
  "function bindLinkEscrow(address)",
  "function pauseCreation(bool)",
  "function pauseAdmissions(bool)"
]);
for (const [proxy, expected] of [
  [input.cards, input.expectedCardsImplementation],
  [input.grading, input.expectedGradingImplementation]
] as const) {
  const stored = await client.getStorageAt({
    address: proxy,
    slot: derivedSlot
  });
  if (`0x${stored?.slice(-40)}`.toLowerCase() !== expected.toLowerCase())
    throw new Error("Proxy implementation differs from reviewed baseline.");
  for (const role of ["CONFIG_ROLE", "UPGRADER_ROLE", "PAUSER_ROLE"]) {
    if (
      !(await client.readContract({
        address: proxy,
        abi: bindAbi,
        functionName: "hasRole",
        args: [keccak256(new TextEncoder().encode(role)), input.admin]
      }))
    )
      throw new Error("Admin lacks required upgrade/configuration authority.");
  }
}
const [cards, usdc, paused, requestCount, gradingBinding] = await Promise.all([
  client.readContract({
    address: input.grading,
    abi: bindAbi,
    functionName: "cards"
  }),
  client.readContract({
    address: input.grading,
    abi: bindAbi,
    functionName: "usdc"
  }),
  client.readContract({
    address: input.grading,
    abi: bindAbi,
    functionName: "admissionsPaused"
  }),
  client.readContract({
    address: input.grading,
    abi: bindAbi,
    functionName: "requestCount"
  }),
  client.readContract({
    address: input.cards,
    abi: bindAbi,
    functionName: "gradingRegistry"
  })
]);
if (
  cards.toLowerCase() !== input.cards.toLowerCase() ||
  gradingBinding.toLowerCase() !== input.grading.toLowerCase()
)
  throw new Error("Existing card/grading bindings do not match.");
const contracts = [
  "YunipalMonsters",
  "PortalGrading",
  "CardPromoRegistry",
  "PortalRandomAdmission",
  "GradingGifts",
  "GiftLinkEscrow"
];
const addresses = Object.fromEntries(
  contracts.map((name, i) => [
    name,
    getContractAddress({ from: input.deployer, nonce: BigInt(input.nonce + i) })
  ])
);
const args: unknown[][] = [
  [],
  [],
  [input.admin, input.cards, input.cardMetadataBase],
  [input.grading, BigInt(input.kindId)],
  [
    input.admin,
    input.grading,
    usdc,
    addresses.CardPromoRegistry,
    input.giftMetadataBase
  ],
  [addresses.GradingGifts]
];
const deployments = [];
for (let i = 0; i < contracts.length; i++) {
  const name = contracts[i];
  const existingCode = await client.getCode({ address: addresses[name] });
  if (existingCode && existingCode !== "0x")
    throw new Error("Predicted deployment address already has code.");
  const artifact = JSON.parse(
    await readFile(
      resolve(`../../contracts/boosters/out-permit/${name}.sol/${name}.json`),
      "utf8"
    )
  );
  if ((artifact.deployedBytecode.object.length - 2) / 2 > 24576)
    throw new Error(`${name} exceeds EIP-170.`);
  const data = encodeDeployData({
    abi: artifact.abi as Abi,
    bytecode: artifact.bytecode.object as Hex,
    args: args[i]
  });
  if ((data.length - 2) / 2 > 49152)
    throw new Error(`${name} exceeds initcode limit.`);
  deployments.push({
    name,
    from: input.deployer,
    nonce: input.nonce + i,
    expectedAddress: addresses[name],
    data,
    value: "0",
    initcodeHash: keccak256(data)
  });
}
const call = (
  purpose: string,
  to: Address,
  functionName: string,
  values: readonly unknown[]
) => ({
  purpose,
  from: input.admin,
  to,
  value: "0",
  data: encodeFunctionData({ abi: bindAbi as Abi, functionName, args: values })
});
const manifest = {
  schema: "yunipals-grading-gifts-upgrade-v1",
  chainId: input.chainId,
  snapshotBlock: (await client.getBlockNumber()).toString(),
  baseline: {
    cardsImplementation: input.expectedCardsImplementation,
    gradingImplementation: input.expectedGradingImplementation,
    requestCount: requestCount.toString(),
    admissionsPaused: paused
  },
  deployments,
  adminCalls: [
    call("Pause admissions for upgrade", input.grading, "pauseAdmissions", [
      true
    ]),
    call(
      "Upgrade cards; preserve existing storage",
      input.cards,
      "upgradeToAndCall",
      [addresses.YunipalMonsters, "0x"]
    ),
    call(
      "Upgrade grading; preserve request bindings",
      input.grading,
      "upgradeToAndCall",
      [addresses.PortalGrading, "0x"]
    ),
    call("Bind PROMO issuer once", addresses.CardPromoRegistry, "bindIssuer", [
      addresses.GradingGifts
    ]),
    call(
      "Bind gift link escrow once",
      addresses.GradingGifts,
      "bindLinkEscrow",
      [addresses.GiftLinkEscrow]
    ),
    call("Bind card PROMO metadata once", input.cards, "bindPromoRegistry", [
      addresses.CardPromoRegistry
    ]),
    call(
      "Bind random grading once",
      input.grading,
      "configureRandomAdmission",
      [addresses.PortalRandomAdmission]
    )
  ],
  activationAfterChecks: [
    call(
      "Enable gift creation after backend/index/UI validation",
      addresses.GradingGifts,
      "pauseCreation",
      [false]
    ),
    ...(paused
      ? []
      : [
          call(
            "Restore previously open admissions",
            input.grading,
            "pauseAdmissions",
            [false]
          )
        ])
  ],
  requiredChecks: [
    "Run storage, runtime and initcode size checks against reviewed baseline.",
    "Rehearse the full manifest on a fork including existing pending grading completion.",
    "Migrate gift ledger and deploy the new portal ingestion ABI as a new release; catch up confirmed cursors.",
    "Compare proxy storage, history, reservations, liabilities and all request bindings before and after upgrade.",
    "Verify raw grading artwork remains unchanged, and PROMO plus fused holo metadata and exported images render.",
    "Enable a dedicated bounded relay and verify zero-ETH recipient claim/open.",
    "Refresh this manifest if deployer nonce, proxy implementations or configuration changes."
  ]
};
await writeFile(outputFile, JSON.stringify(manifest, null, 2) + "\n", {
  mode: 0o600,
  flag: "wx"
});
console.log("Unsigned manifest written. No transactions signed or broadcast.");
