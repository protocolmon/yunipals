import { useState } from "react";
import { Monitor, Smartphone } from "lucide-react";

import { FOCUS } from "@/components/collection-filters/parts";
import { cn } from "@/lib/utils";
import { PriceMenuDesigns } from "./PriceMenus";
import { Prototype, type OptionId } from "./Prototype";

const OPTIONS: {
  id: OptionId;
  name: string;
  pitch: string;
  steps: string;
  chosen?: boolean;
}[] = [
  {
    id: "one-tap",
    name: "One-tap For sale",
    pitch:
      "A “Listed only” switch at the top of the For sale menu shows every listing at once. ETH, POL and BNB chips set a price range without choosing a chain first.",
    steps: "For sale → Listed only"
  },
  {
    id: "auto-scope",
    name: "Today’s menu, always usable",
    pitch:
      "The same Sale availability dropdown, never greyed out. Choosing For sale leaves Solana out by itself; a chain choice opens the price fields.",
    steps: "For sale → dropdown → For sale"
  },
  {
    id: "split",
    name: "For sale in the bar",
    pitch:
      "For sale is a button of its own: tap on, tap off. A separate Price menu holds the currency and range; on a phone, Price moves into the Filters sheet.",
    steps: "For sale",
    chosen: true
  }
];

const COMPARE: { what: string; values: [string, string, string] }[] = [
  {
    what: "Every listing",
    values: ["2 taps", "3 taps", "1 tap"]
  },
  {
    what: "A price range",
    values: [
      "Pick ETH, POL or BNB, then type",
      "Pick a chain, then type",
      "Price → pick a currency, then type"
    ]
  },
  {
    what: "Solana",
    values: [
      "Left out while Listed only is on, with a note",
      "Left out while For sale is chosen, with a note",
      "Left out while For sale is on"
    ]
  },
  {
    what: "Room in the bar",
    values: ["As today", "As today", "One more button"]
  }
];

const TODAY = [
  "With Solana in view, which is the default, every field in the For sale menu is greyed out.",
  "Seeing what is for sale takes a dialog: choose supported chains, choose For sale, apply.",
  "A price range also needs exactly one chain, picked somewhere else."
];

export function Landing() {
  const [option, setOption] = useState<OptionId>("split");
  const [phone, setPhone] = useState(false);
  const picked = OPTIONS.find((item) => item.id === option)!;
  return (
    <div className="space-y-14">
      <p className="max-w-3xl rounded-2xl bg-grape/10 px-5 py-4 text-ink">
        <span className="font-extrabold">Accepted: option 3.</span> For sale is
        one tap in the collection bar, with Price beside it. On the site, Price
        offers each chain&rsquo;s own currencies, as the marketplace prices
        them: ETH and WETH on Ethereum, WETH and POL on Polygon, and BNB.
      </p>
      <section id="price-menu" className="scroll-mt-24 space-y-5">
        <div className="max-w-3xl">
          <h2 className="font-display text-2xl text-ink sm:text-3xl">
            The Price menu: five designs
          </h2>
          <p className="mt-1 text-muted">
            Each one works: pick a coin, type a range or choose Not listed, and
            the line under it says what the cards would show. The coins are the
            ones the marketplace prices in.
          </p>
        </div>
        <PriceMenuDesigns />
      </section>

      <section className="max-w-3xl space-y-4">
        <h2 className="font-display text-2xl text-ink sm:text-3xl">
          Shopping should be one tap
        </h2>
        <p className="text-lg leading-relaxed text-muted">
          Solana has no listings, so “for sale” can only mean Ethereum, Polygon
          and BNB Chain. Leaving Solana out while someone shops hides nothing
          they could buy, yet today the page asks for permission first.
        </p>
        <ul className="space-y-2 text-muted">
          {TODAY.map((line) => (
            <li key={line} className="flex gap-2">
              <span
                aria-hidden="true"
                className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-grape"
              />
              {line}
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl text-ink sm:text-3xl">
              Try the three options
            </h2>
            <p className="mt-1 text-muted">
              Real Yunipals from the collection with example prices. Nothing
              here is a live listing.
            </p>
          </div>
          <div
            role="group"
            aria-label="Preview width"
            className="flex rounded-full bg-line/50 p-1"
          >
            {[
              { value: false, label: "Desktop", Icon: Monitor },
              { value: true, label: "Phone", Icon: Smartphone }
            ].map(({ value, label, Icon }) => (
              <button
                key={label}
                type="button"
                aria-pressed={phone === value}
                onClick={() => setPhone(value)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-bold",
                  FOCUS,
                  phone === value ? "bg-white text-ink shadow-sm" : "text-muted"
                )}
              >
                <Icon aria-hidden="true" size={15} />
                {label}
              </button>
            ))}
          </div>
        </div>

        <div
          role="group"
          aria-label="Options"
          className="grid gap-3 md:grid-cols-3"
        >
          {OPTIONS.map((item, index) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={option === item.id}
              onClick={() => setOption(item.id)}
              className={cn(
                "rounded-2xl border p-4 text-left transition",
                FOCUS,
                option === item.id
                  ? "border-ink bg-white shadow-card"
                  : "border-line bg-white/60 hover:border-ink/30"
              )}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-grape">
                  Option {index + 1}
                </span>
                {item.chosen && (
                  <span className="rounded-full bg-grape/10 px-2 py-0.5 text-[11px] font-extrabold text-grape">
                    Chosen
                  </span>
                )}
              </span>
              <span className="mt-1 block font-extrabold text-ink">
                {item.name}
              </span>
              <span className="mt-1 block text-sm leading-relaxed text-muted">
                {item.pitch}
              </span>
            </button>
          ))}
        </div>

        <div className="rounded-card border border-line bg-[#f7f7fb] p-4 sm:p-6">
          <p className="mb-4 text-sm text-muted">
            <span className="font-bold text-ink">{picked.name}.</span> Every
            listing: <span className="font-bold text-ink">{picked.steps}</span>.
            Try a price range, a price sort and the Chain menu too.
          </p>
          <div
            className={cn(
              phone &&
                "mx-auto w-full max-w-[390px] rounded-[2rem] border-[6px] border-ink/80 bg-white p-3 shadow-cardHover"
            )}
          >
            <Prototype option={option} phone={phone} />
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="font-display text-2xl text-ink sm:text-3xl">
          Side by side
        </h2>
        <div className="overflow-x-auto rounded-card border border-line bg-white">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead>
              <tr className="border-b border-line">
                <th scope="col" className="p-4 font-bold text-muted">
                  <span className="sr-only">What</span>
                </th>
                {OPTIONS.map((item, index) => (
                  <th
                    key={item.id}
                    scope="col"
                    className="p-4 font-extrabold text-ink"
                  >
                    {index + 1}. {item.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {COMPARE.map((row) => (
                <tr
                  key={row.what}
                  className="border-b border-line last:border-0"
                >
                  <th scope="row" className="p-4 font-bold text-ink">
                    {row.what}
                  </th>
                  {row.values.map((value, index) => (
                    <td key={index} className="p-4 text-muted">
                      {value}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="max-w-3xl text-sm text-muted">
          In every option, turning For sale off brings Solana back with the
          chains chosen before, and a price sort turns on listings in one
          currency. The marketplace and its listings stay as they are; only how
          they are reached changes.
        </p>
      </section>
    </div>
  );
}
