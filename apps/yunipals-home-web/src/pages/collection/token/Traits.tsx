import { Facts } from "@/components/detail/layout";
import type { DisplayChainId } from "@/data/chains";
import type { TokenAttribute, YunipalToken } from "@/lib/yunipalsIndexer";
import { DateToggle } from "@/components/detail/atoms";

/** Type, Color and Horn always lead the trait list, in this order. */
const LEADING_TRAITS = ["type", "color", "horn"];

/** Yes/no attributes shown as flags under the rarity points, not as traits. */
const FLAG_TRAITS = ["special", "first edition", "airdrop"];

/** Shown beside the name, or internal identifiers: never in the trait list. */
const HIDDEN_TRAITS = [
  "booster",
  "nfb",
  "nfb number",
  "rarity points",
  "rarity points capped",
  "rarity capped"
];

/** Traits whose value is a chain name and gets that chain's icon. */
const CHAIN_TRAITS = ["origin chain", "opening network"];

const CHAIN_BY_NAME: Record<string, DisplayChainId> = {
  ethereum: "ethereum",
  polygon: "polygon",
  base: "base",
  "bnb chain": "bnb",
  "binance smart chain": "bnb",
  solana: "solana",
  "solana mainnet": "solana"
};

function orderTraits(attributes: readonly TokenAttribute[]) {
  const label = (attribute: TokenAttribute) =>
    attribute.trait_type.toLowerCase();
  const rank = (attribute: TokenAttribute) => {
    const index = LEADING_TRAITS.indexOf(label(attribute));
    return index === -1 ? LEADING_TRAITS.length : index;
  };
  return attributes
    .filter(
      (attribute) =>
        !FLAG_TRAITS.includes(label(attribute)) &&
        !HIDDEN_TRAITS.includes(label(attribute))
    )
    .map((attribute, index) => ({ attribute, index }))
    .sort((a, b) => rank(a.attribute) - rank(b.attribute) || a.index - b.index)
    .map(({ attribute }) => attribute);
}

function TraitValue({ attribute }: { attribute: TokenAttribute }) {
  const { value } = attribute;
  if (attribute.display_type === "date" && typeof value === "number")
    return <DateToggle timestamp={value} />;
  if (value === null || value === undefined) return <span>Unknown</span>;
  return <span>{String(value)}</span>;
}

/** The Yunipal's traits as labelled facts, two to a row. */
export function Traits({ token }: { token: YunipalToken }) {
  const traits = orderTraits(token.attributes ?? []);
  if (traits.length === 0)
    return (
      <p className="mt-2 text-[13px] text-muted">
        Traits will appear here once the metadata is available.
      </p>
    );
  return (
    <Facts
      facts={traits.map((attribute) => ({
        label: attribute.trait_type,
        value: <TraitValue attribute={attribute} />,
        chain: CHAIN_TRAITS.includes(attribute.trait_type.toLowerCase())
          ? CHAIN_BY_NAME[String(attribute.value).toLowerCase()]
          : undefined
      }))}
    />
  );
}
