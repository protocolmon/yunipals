import {
  erc20Abi,
  erc721Abi,
  getAddress,
  parseAbi,
  parseEventLogs,
  zeroAddress,
  zeroHash,
  type Address,
  type Hex,
  type TransactionReceipt
} from "viem";

import { catalogCurrencies, historicalSaleCurrencies } from "./catalogCurrency";
import { parseMarketOrder, type MarketOrder } from "./marketOrder";
import {
  bnbOfferCurrency,
  marketplaceChains,
  seaportDeployment,
  type MarketplaceChain
} from "./registry";
import { seaportEventAbi } from "./seaportEvents";

export type SaleBlock = { number: bigint; hash: Hex; timestamp: bigint };
export type ObservedMarketSale = {
  eventId: string;
  asset: MarketOrder["asset"];
  orderHash: Hex;
  protocolAddress: Address;
  kind: "listing-filled" | "offer-accepted";
  seller: Address;
  nftRecipient: Address;
  currency: MarketOrder["currency"];
  grossAmount: string;
  sellerProceeds: string;
  fees: MarketOrder["fees"];
  transactionHash: Hex;
  blockNumber: string;
  blockHash: Hex;
  blockTimestamp: string;
  fulfillmentLogIndex: number;
  transferLogIndex: number;
};

type Payment = { recipient: Address; amount: bigint };
type SaleEconomics = Pick<
  MarketOrder,
  | "asset"
  | "side"
  | "orderHash"
  | "protocolAddress"
  | "maker"
  | "currency"
  | "fees"
  | "grossAmount"
  | "sellerProceeds"
>;
function sameAddress(left: Address, right: Address) {
  return getAddress(left) === getAddress(right);
}
function samePayments(
  actual: readonly Payment[],
  expected: readonly Payment[]
) {
  const totals = (payments: readonly Payment[]) => {
    const result = new Map<Address, bigint>();
    for (const payment of payments) {
      const address = getAddress(payment.recipient);
      result.set(address, (result.get(address) ?? 0n) + payment.amount);
    }
    return result;
  };
  const left = totals(actual),
    right = totals(expected);
  return (
    left.size === right.size &&
    [...left].every(([address, amount]) => right.get(address) === amount)
  );
}

/**
 * Extract one supported sale for a known order from authoritative chain data.
 * The caller must verify RPC chain identity, canonical block hash and finality
 * before publishing it as confirmed. This function does not establish source
 * attribution, current NFT lifecycle, or payer identity from receipt.from.
 */
export function observeMarketSale(
  knownOrder: MarketOrder,
  receipt: TransactionReceipt,
  block: SaleBlock
): ObservedMarketSale {
  const order = parseMarketOrder(knownOrder);
  if (
    block.timestamp < BigInt(order.startTime) ||
    block.timestamp >= BigInt(order.endTime)
  )
    throw new Error("Sale falls outside the known order's signed time range.");
  return observeSaleEconomics(order, receipt, block);
}

/** A collection event was seen, but its economics cannot be separated safely. */
export class UnsupportedCollectionSaleError extends Error {}

function decodeSaleReceipt(receipt: TransactionReceipt) {
  if (receipt.logs.length > 10_000)
    throw new Error("Receipt exceeds sale decoding capacity.");
  return {
    fulfillments: parseEventLogs({
      abi: seaportEventAbi,
      eventName: "OrderFulfilled",
      logs: receipt.logs,
      strict: true
    }).filter((log) => sameAddress(log.address, seaportDeployment.address)),
    transfers: parseEventLogs({
      abi: erc721Abi,
      eventName: "Transfer",
      logs: receipt.logs,
      strict: true
    })
  };
}
type DecodedSaleReceipt = ReturnType<typeof decodeSaleReceipt>;

type Fulfillment = DecodedSaleReceipt["fulfillments"][number];
const matchedAbi = parseAbi(["event OrdersMatched(bytes32[] orderHashes)"]);

// Only pair adjacent, complementary orders in one complete Seaport match.
// Hashes can repeat in a sweep, so identify fills by collection, NFT and log.
function matchedOrders(
  chain: MarketplaceChain,
  receipt: TransactionReceipt,
  decoded: DecodedSaleReceipt,
  indices: readonly number[]
) {
  const pairs = new Map<number, Fulfillment>();
  if ((chain !== "ethereum" && chain !== "polygon") || indices.length < 2)
    return pairs;
  const markers = parseEventLogs({
    abi: matchedAbi,
    logs: receipt.logs,
    strict: true
  }).filter((log) => sameAddress(log.address, seaportDeployment.address));
  const marker = markers[0];
  const orders = decoded.fulfillments;
  if (
    !marker ||
    markers.length !== 1 ||
    marker.topics.length !== 1 ||
    marker.args.orderHashes.length !== orders.length ||
    !orders.every(
      (log, i) =>
        log.args.orderHash === marker.args.orderHashes[i] &&
        log.logIndex! < marker.logIndex!
    )
  )
    return pairs;
  const collection = marketplaceChains[chain].contractAddress;
  const requested = new Set(indices);
  const transfers = parseEventLogs({
    abi: erc20Abi,
    eventName: "Transfer",
    logs: receipt.logs.filter(
      (log) => log.topics.length === 3 && log.data.length === 66
    ),
    strict: true
  });
  const used = new Set<number>();
  for (const [i, bid] of orders.entries()) {
    const counter = orders[i + 1];
    if (
      !counter ||
      !requested.has(bid.logIndex!) ||
      !requested.has(counter.logIndex!)
    )
      continue;
    const {
      offerer: buyer,
      recipient: seller,
      offer,
      consideration
    } = bid.args;
    const listing = counter.args;
    const gross = offer[0],
      nft = listing.offer[0];
    if (
      !gross ||
      gross.itemType !== 1 ||
      offer.length !== 1 ||
      !nft ||
      nft.itemType !== 2 ||
      nft.amount !== 1n ||
      listing.offer.length !== 1 ||
      !sameAddress(nft.token, collection) ||
      bid.logIndex! >= counter.logIndex! ||
      !sameAddress(listing.offerer, seller) ||
      !sameAddress(listing.recipient, seller) ||
      sameAddress(buyer, seller) ||
      listing.orderHash === zeroHash ||
      listing.orderHash === bid.args.orderHash ||
      !consideration.some(
        (item) =>
          item.itemType === 2 &&
          sameAddress(item.token, collection) &&
          item.identifier === nft.identifier
      ) ||
      decoded.transfers.filter(
        (log) =>
          sameAddress(log.address, collection) &&
          log.args.tokenId === nft.identifier
      ).length !== 1
    )
      continue;
    const fees = consideration.filter((item) => item.itemType === 1);
    const payments = [...fees, ...listing.consideration];
    if (
      consideration.length > 16 ||
      listing.consideration.length > 16 ||
      fees.some((item) => sameAddress(item.recipient, seller)) ||
      listing.consideration.filter((item) =>
        sameAddress(item.recipient, seller)
      ).length !== 1 ||
      !payments.every(
        (item) =>
          item.itemType === 1 &&
          item.identifier === 0n &&
          sameAddress(item.token, gross.token) &&
          item.recipient !== zeroAddress &&
          item.amount > 0n
      ) ||
      payments.reduce((sum, item) => sum + item.amount, 0n) !== gross.amount
    )
      continue;
    // A transfer can substantiate only one payout, even across repeated fills.
    const claimed = new Set<number>();
    for (const payment of payments) {
      const transfer = transfers.find(
        (log) =>
          log.logIndex! > marker.logIndex! &&
          !used.has(log.logIndex!) &&
          !claimed.has(log.logIndex!) &&
          sameAddress(log.address, gross.token) &&
          sameAddress(log.args.from, buyer) &&
          sameAddress(log.args.to, payment.recipient) &&
          log.args.value === payment.amount
      );
      if (!transfer) break;
      verifySaleLog(receipt, transfer);
      claimed.add(transfer.logIndex!);
    }
    if (claimed.size !== payments.length) continue;
    verifySaleLog(receipt, marker);
    verifySaleLog(receipt, counter);
    for (const index of claimed) used.add(index);
    pairs.set(bid.logIndex!, counter);
  }
  return pairs;
}

function verifySaleLog(
  receipt: TransactionReceipt,
  log: TransactionReceipt["logs"][number]
) {
  if (
    log.removed ||
    log.blockNumber !== receipt.blockNumber ||
    log.blockHash?.toLowerCase() !== receipt.blockHash.toLowerCase() ||
    log.transactionHash?.toLowerCase() !==
      receipt.transactionHash.toLowerCase() ||
    log.transactionIndex !== receipt.transactionIndex ||
    log.logIndex === null ||
    !Number.isSafeInteger(log.logIndex) ||
    log.logIndex < 0 ||
    receipt.logs.filter((other) => other.logIndex === log.logIndex).length !== 1
  )
    throw new Error("Invalid sale log evidence.");
}

/**
 * Verify a bounded batch against one receipt. Decoded evidence exists only for
 * this synchronous call; it is never cached across receipts or mutations.
 * A proven matched pair returns just the bid log. A null sale is an explicit
 * unsupported-economics exclusion for one log. Missing events,
 * unrelated events and invalid proofs still reject the entire batch.
 */
export function observeCollectionSales(
  chain: MarketplaceChain,
  receipt: TransactionReceipt,
  block: SaleBlock,
  logIndices: readonly number[]
): { logIndex: number; sale: ObservedMarketSale | null }[] {
  if (logIndices.length > 512 || new Set(logIndices).size !== logIndices.length)
    throw new Error("Invalid collection sale batch.");
  const decoded = decodeSaleReceipt(receipt);
  const pairs = matchedOrders(chain, receipt, decoded, logIndices);
  const consumed = new Set<number>();
  const results = logIndices.map((logIndex) => {
    const counter = pairs.get(logIndex);
    try {
      const sale = observeDecodedCollectionSale(
        chain,
        receipt,
        block,
        logIndex,
        decoded,
        counter
      );
      if (!sale) throw new Error("Collection fulfillment disappeared.");
      if (counter) consumed.add(counter.logIndex!);
      return { logIndex, sale };
    } catch (error) {
      if (!(error instanceof UnsupportedCollectionSaleError)) throw error;
      return { logIndex, sale: null };
    }
  });
  return results.filter(({ logIndex }) => !consumed.has(logIndex));
}

/**
 * Read executed economics directly from a Seaport event, including orders that
 * were never admitted by this app or seen by discovery before settlement.
 * Returns null only when the event has no NFT from this collection. Unsupported
 * collection events throw so a replay cannot silently claim complete coverage.
 * This proves no OpenSea origin, payer identity, or current ownership. The caller
 * must establish chain identity, historical runtime code, canonicality and depth.
 */
export function observeCollectionSale(
  chain: MarketplaceChain,
  receipt: TransactionReceipt,
  block: SaleBlock,
  logIndex: number
): ObservedMarketSale | null {
  return observeDecodedCollectionSale(
    chain,
    receipt,
    block,
    logIndex,
    decodeSaleReceipt(receipt)
  );
}

function observeDecodedCollectionSale(
  chain: MarketplaceChain,
  receipt: TransactionReceipt,
  block: SaleBlock,
  logIndex: number,
  decoded: DecodedSaleReceipt,
  counter?: Fulfillment
): ObservedMarketSale | null {
  const config = marketplaceChains[chain];
  if (!config || !Number.isSafeInteger(logIndex) || logIndex < 0)
    throw new Error("Invalid collection sale scope.");
  const { fulfillments } = decoded;
  const events = fulfillments.filter((log) => log.logIndex === logIndex);
  if (events.length !== 1)
    throw new Error("Missing or duplicate Seaport event.");
  const { offerer, recipient, offer, consideration, orderHash } =
    events[0]!.args;
  const isCollectionNft = (item: { itemType: number; token: Address }) =>
    item.itemType >= 2 && sameAddress(item.token, config.contractAddress);
  if (![...offer, ...consideration].some(isCollectionNft)) return null;
  const unsupported = (): never => {
    throw new UnsupportedCollectionSaleError(
      "Collection sale has unsupported or ambiguous economics."
    );
  };
  if (
    offer.length !== 1 ||
    consideration.length === 0 ||
    consideration.length > 16
  )
    unsupported();
  const side = isCollectionNft(offer[0]!) ? "listing" : "offer";
  const nfts = (side === "listing" ? offer : consideration).filter(
    isCollectionNft
  );
  if (nfts.length !== 1 || nfts[0]!.itemType !== 2 || nfts[0]!.amount !== 1n)
    unsupported();
  const nft = nfts[0]!;
  // Matching orders can emit both the bid and a counter-order for one NFT
  // transfer. Each event describes only part of the fee/proceeds allocation;
  // treating either as an independent sale can double-count or misstate it.
  if (
    fulfillments.some(
      (log) =>
        log !== counter &&
        log.logIndex !== logIndex &&
        [...log.args.offer, ...log.args.consideration].some(
          (item) => isCollectionNft(item) && item.identifier === nft.identifier
        )
    )
  )
    unsupported();
  const payments = side === "listing" ? consideration : offer;
  const currency = [
    ...historicalSaleCurrencies(chain),
    ...(chain === "bnb" && side === "offer" ? [bnbOfferCurrency] : [])
  ].find((candidate) => sameAddress(candidate.address, payments[0]!.token));
  if (!currency || (side === "offer" && currency.address === zeroAddress))
    unsupported();
  const seller = side === "listing" ? offerer : recipient;
  const principal =
    side === "listing"
      ? consideration.find((item) => sameAddress(item.recipient, seller))
      : undefined;
  if (side === "listing" && !principal) unsupported();
  const feeItems = consideration.filter((item) =>
    side === "listing" ? item !== principal : item !== nft
  );
  const counterFees =
    counter?.args.consideration.filter(
      (item) => !sameAddress(item.recipient, seller)
    ) ?? [];
  const allFees = [...feeItems, ...counterFees];
  const fees = allFees.map((item) => ({
    recipient: item.recipient,
    amount: item.amount.toString()
  }));
  const gross =
    side === "listing"
      ? consideration.reduce((sum, item) => sum + item.amount, 0n)
      : offer[0]!.amount;
  const proceeds = gross - allFees.reduce((sum, item) => sum + item.amount, 0n);
  if (proceeds <= 0n) unsupported();
  // Every item/recipient/currency/amount and the actual NFT Transfer are checked
  // by the same receipt verifier as known orders. No synthetic signed order or
  // maker signature is constructed from these execution amounts.
  return observeSaleEconomics(
    {
      asset: {
        chain,
        chainId: config.chainId,
        contractAddress: getAddress(config.contractAddress),
        tokenId: nft.identifier.toString()
      },
      side,
      orderHash,
      protocolAddress: seaportDeployment.address,
      maker: offerer,
      currency: {
        address: getAddress(currency!.address),
        symbol: currency!.symbol,
        decimals: currency!.decimals
      },
      fees,
      grossAmount: gross.toString(),
      sellerProceeds: proceeds.toString()
    },
    receipt,
    block,
    logIndex,
    decoded,
    counterFees
  );
}

function observeSaleEconomics(
  order: SaleEconomics,
  receipt: TransactionReceipt,
  block: SaleBlock,
  eventIndex?: number,
  decoded?: DecodedSaleReceipt,
  counterFees: readonly Payment[] = []
): ObservedMarketSale {
  const fail = () => {
    throw new Error(
      "The receipt does not establish this individual marketplace sale."
    );
  };
  if (
    order.orderHash === zeroHash ||
    receipt.status !== "success" ||
    block.hash === zeroHash ||
    block.number < 0n ||
    block.timestamp < 0n ||
    receipt.blockHash.toLowerCase() !== block.hash.toLowerCase() ||
    receipt.blockNumber !== block.number ||
    receipt.transactionHash === zeroHash ||
    receipt.logs.length > 10_000
  )
    fail();

  const currencies = [
    ...(eventIndex === undefined
      ? catalogCurrencies(order.asset.chain)
      : historicalSaleCurrencies(order.asset.chain)),
    ...(order.asset.chain === "bnb" && order.side === "offer"
      ? [bnbOfferCurrency]
      : [])
  ];
  if (
    !currencies.some(
      (currency) =>
        sameAddress(currency.address, order.currency.address) &&
        currency.symbol === order.currency.symbol &&
        currency.decimals === order.currency.decimals
    )
  )
    fail();
  if (order.side === "offer" && order.currency.address === zeroAddress) fail();

  const evidence = decoded ?? decodeSaleReceipt(receipt);
  const logs = evidence.fulfillments.filter(
    (log) =>
      sameAddress(log.address, seaportDeployment.address) &&
      log.args.orderHash.toLowerCase() === order.orderHash.toLowerCase() &&
      // Historical collection orders can fill several distinct NFTs in one
      // receipt. Known admitted orders still require a unique matching hash.
      (eventIndex === undefined || log.logIndex === eventIndex)
  );
  if (logs.length !== 1) fail();
  const fulfillment = logs[0]!;
  const { offerer, recipient, offer, consideration } = fulfillment.args;
  if (
    !sameAddress(offerer, order.maker) ||
    recipient === zeroAddress ||
    offer.length !== 1 ||
    !consideration.length ||
    consideration.length > 16
  )
    fail();
  const seller = getAddress(order.side === "listing" ? offerer : recipient);
  const nftRecipient = getAddress(
    order.side === "listing" ? recipient : offerer
  );
  if (seller === zeroAddress || nftRecipient === zeroAddress) fail();
  const nft = (item: {
    itemType: number;
    token: Address;
    identifier: bigint;
    amount: bigint;
  }) =>
    item.itemType === 2 &&
    sameAddress(item.token, order.asset.contractAddress) &&
    item.identifier.toString() === order.asset.tokenId &&
    item.amount === 1n;
  const payment = (item: {
    itemType: number;
    token: Address;
    identifier: bigint;
    amount: bigint;
  }) =>
    item.itemType === (order.currency.address === zeroAddress ? 0 : 1) &&
    sameAddress(item.token, order.currency.address) &&
    item.identifier === 0n &&
    item.amount > 0n;
  const fees = order.fees.map((fee) => ({
    recipient: fee.recipient,
    amount: BigInt(fee.amount)
  }));
  const principal = { recipient: seller, amount: BigInt(order.sellerProceeds) };
  if (order.side === "listing") {
    if (
      !nft(offer[0]!) ||
      !consideration.every(payment) ||
      !samePayments(consideration, [principal, ...fees])
    )
      fail();
  } else {
    const receivedNfts = consideration.filter(nft);
    const receivedPayments = consideration.filter(payment);
    if (
      !payment(offer[0]!) ||
      offer[0]!.amount.toString() !== order.grossAmount ||
      receivedNfts.length !== 1 ||
      !sameAddress(receivedNfts[0]!.recipient, nftRecipient) ||
      receivedPayments.length + 1 !== consideration.length ||
      !samePayments([...receivedPayments, ...counterFees], fees)
    )
      fail();
  }

  const transfers = evidence.transfers.filter(
    (log) =>
      sameAddress(log.address, order.asset.contractAddress) &&
      log.args.tokenId.toString() === order.asset.tokenId &&
      sameAddress(log.args.from, seller) &&
      sameAddress(log.args.to, nftRecipient)
  );
  if (transfers.length !== 1) fail();
  const transfer = transfers[0]!;
  for (const log of [fulfillment, transfer]) verifySaleLog(receipt, log);
  const fulfillmentLogIndex = fulfillment.logIndex!;
  return {
    eventId: `${order.asset.chainId}:${block.hash.toLowerCase()}:${fulfillmentLogIndex}`,
    asset: order.asset,
    orderHash: order.orderHash,
    protocolAddress: order.protocolAddress,
    kind: order.side === "listing" ? "listing-filled" : "offer-accepted",
    seller,
    nftRecipient,
    currency: order.currency,
    grossAmount: order.grossAmount,
    sellerProceeds: order.sellerProceeds,
    fees: order.fees,
    transactionHash: receipt.transactionHash,
    blockNumber: block.number.toString(),
    blockHash: block.hash,
    blockTimestamp: block.timestamp.toString(),
    fulfillmentLogIndex,
    transferLogIndex: transfer.logIndex!
  };
}
