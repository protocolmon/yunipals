import { getAddress, zeroAddress, type Address } from "viem";

import {
  createNativeListing,
  type NativeListingInput,
  type SeaportOrderComponents
} from "./seaport";

export type LegacyOfferInput = Omit<NativeListingInput, "seller"> & {
  buyer: Address;
  paymentToken: Address;
};

/** Reproduce external and legacy bids for rejection, cancellation and sale history tests. */
export function legacyOfferFixture(
  input: LegacyOfferInput
): SeaportOrderComponents {
  const token = getAddress(input.paymentToken);
  if (token === zeroAddress) throw new Error("Payment token cannot be zero.");
  const listing = createNativeListing({ ...input, seller: input.buyer });
  const nft = listing.offer[0]!;
  return {
    ...listing,
    offer: [
      {
        itemType: 1,
        token,
        identifierOrCriteria: 0n,
        startAmount: input.totalPrice,
        endAmount: input.totalPrice
      }
    ],
    consideration: [
      { ...nft, recipient: listing.offerer },
      ...listing.consideration
        .slice(1)
        .map((fee) => ({ ...fee, itemType: 1, token }))
    ]
  };
}
