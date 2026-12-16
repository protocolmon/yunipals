import { useState, type ReactNode } from "react";
import { ArrowRight, LayoutGrid } from "lucide-react";

import {
  cloneCollectionFilters,
  updateCollectionChains,
  type CollectionFilters
} from "@/lib/collectionBrowserFilters";
import { cn } from "@/lib/utils";
import { FilterSheet, MatchCount } from "./FilterSheet";
import { canCountMatches, scoped, useMatchCount } from "./hooks/useFilterData";
import { usePhoneScreen } from "./hooks/usePhoneScreen";
import {
  activeFilters,
  availableFlags,
  findFacet,
  isFlagOn,
  MORE_TRAITS,
  offers,
  rarityLabel,
  resetFilters,
  scopeChains,
  selectedValues,
  showsCounts,
  toggleTraitValue,
  type FilterState
} from "./model";
import {
  ActiveChips,
  ChainToggles,
  ColorSwatches,
  FiltersButton,
  FlagSwitches,
  FOCUS,
  LevelPicker,
  MetadataChoice,
  PILL,
  PILL_OFF,
  PILL_ON,
  Popover,
  RarityRange,
  ValueList
} from "./parts";
import { narrowedBy, possibleIn } from "./rules";
import { ForSaleButton, PriceMenu } from "./SaleFilters";
import { MENU, TraitPanel } from "./TraitPanel";

/** Extras left out of the bar to keep it short; the explorer has them. */
const EXPLORER_ONLY_FLAGS = ["celestial"];

/**
 * The filter bar over the cards, and the trait explorer in a dialog for a
 * deeper look. The bar applies each choice at once. The explorer's choices
 * are a draft until "Show N Yunipals", which says how many match first.
 *
 * With `state.market`, For sale and Price follow the traits; on a phone,
 * Price is in the Filters sheet. The page brings its own sort, count and
 * cards; the state's offer leaves out filters its cards cannot take.
 */
export function FilterBar({
  state,
  phone = false,
  sale,
  sort,
  summary,
  results
}: {
  state: FilterState;
  /** The page previews a phone: the explorer opens at phone width too. */
  phone?: boolean;
  /** Other sale filters after the traits, where `state.market` is off. */
  sale?: ReactNode;
  sort?: ReactNode;
  summary?: ReactNode;
  results?: ReactNode;
}) {
  const { filters, setFilters, facets } = state;
  const chains = scopeChains(state);
  const [open, setOpen] = useState(false);
  const [pane, setPane] = useState("Type");
  const [draft, setDraft] = useState<CollectionFilters>(filters);
  // Show says how many match where the page counts its cards, and the
  // marketplace counts sale filters.
  // Mirror the page's chain transition before counting, including restoration
  // of Solana when a sale filter is removed from the draft.
  const applied = updateCollectionChains(
    scoped(filters, chains),
    scoped(draft, chains)
  );
  const countable = showsCounts(state) && canCountMatches(applied, chains);
  const preview = useMatchCount(applied, {
    enabled: open && countable,
    chains
  });
  const phoneScreen = usePhoneScreen();
  // On a phone, or the page's phone preview, the explorer is a sheet.
  const compact = phone || phoneScreen;
  const draftState: FilterState = {
    ...state,
    filters: draft,
    setFilters: setDraft
  };

  // The explorer opens on Shortcuts, or the first trait a page offers.
  const firstPane = offers(state, "Shortcuts")
    ? "Shortcuts"
    : (state.offer?.panes[0] ?? "Type");
  const explore = (at: string) => {
    setDraft(cloneCollectionFilters(filters));
    setPane(at);
    setOpen(true);
  };

  /** The one way from a menu into the explorer, opened on that trait. */
  const deepDive = (at: string, close: () => void) => (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={() => {
        close();
        explore(at);
      }}
      className={cn(
        "mt-2 flex w-full items-center justify-between gap-2 rounded-xl bg-lavender/30 px-3 py-2 text-left text-xs font-bold text-ink hover:bg-lavender/60",
        FOCUS
      )}
    >
      Deep dive
      <ArrowRight aria-hidden="true" size={14} />
    </button>
  );
  const trait = (traitType: string) => (
    <Popover
      label={traitType}
      active={selectedValues(filters, traitType).length}
    >
      {(close) => (
        <>
          <ValueList
            facet={findFacet(facets, traitType)}
            selected={selectedValues(filters, traitType)}
            onToggle={(value) =>
              setFilters(toggleTraitValue(filters, traitType, value))
            }
            byVersion={traitType === "Type"}
            possible={possibleIn(filters, traitType)}
            ruledOutBy={narrowedBy(filters, traitType)}
            counts={showsCounts(state)}
            limit={state.offer?.traitLimit}
          />
          {deepDive(traitType, close)}
        </>
      )}
    </Popover>
  );

  const flagsOn = availableFlags(facets).filter((flag) =>
    isFlagOn(flag, filters)
  );
  const barFlags = flagsOn.filter(
    (flag) => !EXPLORER_ONLY_FLAGS.includes(flag.id)
  ).length;
  // Choices the bar has no button for: the explorer's button counts them.
  const explorerOnly =
    MORE_TRAITS.reduce(
      (sum, item) => sum + selectedValues(filters, item).length,
      0
    ) +
    flagsOn.length -
    barFlags;

  // On a phone every trait is in the sheet; sale filters keep their own.
  const chosen = activeFilters(filters).filter(
    (chip) => chip.key !== "market"
  ).length;

  return (
    <div className="space-y-4">
      {/* A phone's bar stays one line: the sort gives way, not the filters. */}
      <div
        className={cn(
          "flex items-center gap-2",
          compact ? "flex-nowrap" : "flex-wrap"
        )}
      >
        {compact ? (
          <FiltersButton chosen={chosen} onClick={() => explore(MENU)} />
        ) : (
          <>
            {offers(state, "Type") && trait("Type")}
            {offers(state, "Color") && (
              <Popover
                label="Color"
                active={selectedValues(filters, "Color").length}
                width="w-[22rem]"
              >
                {(close) => (
                  <>
                    <ColorSwatches state={state} />
                    {deepDive("Color", close)}
                  </>
                )}
              </Popover>
            )}
            {offers(state, "Horn") && trait("Horn")}
            {offers(state, "Rarity") && (
              <Popover
                label={rarityLabel(filters) ?? "Rarity"}
                active={rarityLabel(filters) ? 1 : 0}
                badge={false}
              >
                {() => (
                  <>
                    <LevelPicker state={state} />
                    <div className="mt-3 border-t border-line pt-3">
                      <RarityRange state={state} />
                    </div>
                  </>
                )}
              </Popover>
            )}
            {offers(state, "Extras") && (
              <Popover
                label="Extras"
                active={barFlags + Number(filters.metadata !== "all")}
              >
                {(close) => (
                  <>
                    <FlagSwitches state={state} hide={EXPLORER_ONLY_FLAGS} />
                    {state.metadata && (
                      <div className="mt-3 border-t border-line px-2 pt-3">
                        <MetadataChoice state={state} />
                      </div>
                    )}
                    {deepDive("Extras", close)}
                  </>
                )}
              </Popover>
            )}
            {chains.length > 1 && offers(state, "Chain") && (
              <Popover
                label="Chain"
                active={
                  // Chains a sale filter narrowed to are its own, not picked
                  // here: counting them would widen the bar as it turns on.
                  filters.marketReturnChains
                    ? 0
                    : filters.chains.length +
                      (filters.excludedChains ?? []).length
                }
                width="w-[24rem]"
              >
                {() => (
                  <div>
                    <ChainToggles state={state} compact />
                    <p className="mt-2 text-xs text-muted">
                      None picked shows all {chains.length} chains.
                    </p>
                  </div>
                )}
              </Popover>
            )}
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => explore(firstPane)}
              className={cn(PILL, explorerOnly ? PILL_ON : PILL_OFF)}
            >
              <LayoutGrid aria-hidden="true" size={14} />
              All traits
              {explorerOnly > 0 && (
                <span className="grid h-5 min-w-5 place-items-center rounded-full bg-white px-1 text-[10px] font-black text-ink">
                  {explorerOnly}
                </span>
              )}
            </button>
          </>
        )}
        {state.market ? (
          <>
            <ForSaleButton state={state} />
            {!compact && <PriceMenu state={state} />}
          </>
        ) : (
          sale
        )}
        {sort && (
          <div className="ml-auto flex min-w-0 justify-end [&>button]:max-w-full">
            {sort}
          </div>
        )}
      </div>
      {/* Kept even when empty, so the first filter chosen does not move
          the cards: at a chip's height, and on a phone, a line of chips that
          swipes under the count. */}
      {compact ? (
        <div className="space-y-2">
          {summary}
          {/* A chip and the swiping row's padding under it. */}
          <div className="min-h-8">
            <ActiveChips state={state} oneLine />
          </div>
        </div>
      ) : (
        <div className="flex min-h-7 flex-wrap items-center gap-x-4 gap-y-2">
          {summary}
          <ActiveChips state={state} />
        </div>
      )}
      {results}

      <FilterSheet
        open={open}
        onClosed={() => setOpen(false)}
        compact={compact}
        phoneScreen={phoneScreen}
        chosen={activeFilters(draft).length}
        chips={
          <ActiveChips
            state={draftState}
            clearAll={false}
            inSheet={compact}
            className={compact ? undefined : "mt-3"}
          />
        }
        onClearAll={() => setDraft(resetFilters(draft))}
        showLabel={
          countable ? (
            <>
              Show <MatchCount total={preview.total} error={preview.error} />
              {preview.total === 1 ? "Yunipal" : "Yunipals"}
            </>
          ) : (
            "Show Yunipals"
          )
        }
        onShow={() => setFilters(draft)}
      >
        <TraitPanel
          state={draftState}
          pane={pane}
          onPane={setPane}
          compact={compact}
          listClassName={compact ? "" : "max-h-[min(50vh,460px)]"}
        />
      </FilterSheet>
    </div>
  );
}
