import {
  erc721Abi,
  getAddress,
  isAddress,
  isAddressEqual,
  parseEventLogs,
  zeroAddress,
  type Address,
  type TransactionReceipt
} from "viem";

export type NftTransfer = {
  collection: Address;
  tokenId: string;
  sender: Address;
  recipient: Address;
};

export function transferRecipient(
  input: string,
  sender: Address,
  collection: Address
): Address {
  const value = input.trim();
  if (!isAddress(value))
    throw new Error(
      "Enter a valid wallet address (0x…). ENS names are not supported."
    );
  const recipient = getAddress(value);
  if (
    isAddressEqual(recipient, zeroAddress) ||
    recipient.toLowerCase() === "0x000000000000000000000000000000000000dead"
  )
    throw new Error("Choose a recipient wallet, not a burn address.");
  if (isAddressEqual(recipient, sender))
    throw new Error("This Yunipal already belongs to that wallet.");
  if (isAddressEqual(recipient, collection))
    throw new Error(
      "Use the recipient’s wallet, not the NFT contract address."
    );
  return recipient;
}

export function confirmedNftTransfer(
  receipt: Pick<TransactionReceipt, "status" | "logs">,
  transfer: NftTransfer
) {
  return (
    receipt.status === "success" &&
    parseEventLogs({
      abi: erc721Abi,
      eventName: "Transfer",
      logs: receipt.logs.filter((log) =>
        isAddressEqual(log.address, transfer.collection)
      )
    }).some(
      ({ args }) =>
        args.tokenId === BigInt(transfer.tokenId) &&
        isAddressEqual(args.from, transfer.sender) &&
        isAddressEqual(args.to, transfer.recipient)
    )
  );
}
