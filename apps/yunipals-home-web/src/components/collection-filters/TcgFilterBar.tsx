import { useEffect, useState, type ReactNode } from "react";
import { Check } from "lucide-react";

import {
  cloneCollectionFilters,
  type CollectionFilters
} from "@/lib/collectionBrowserFilters";
import { sequenceNumber } from "@/lib/tcgCollectionFilters";
import { cn } from "@/lib/utils";
import { FilterSheet } from "./FilterSheet";
import { usePhoneScreen } from "./hooks/usePhoneScreen";
import {
  selectedValues,
  setTraitValues,
  swatch,
  toggleTraitValue,
  type FilterState
} from "./model";
import {
  ActiveChips,
  FiltersButton,
  FOCUS,
  PILL_OFF,
  PILL_ON,
  Popover
} from "./parts";
import {
  glitterLabel,
  SEQUENCE,
  sequenceLabel,
  TCG_PROFILE,
  TCG_TRAITS,
  tcgChips,
  tcgClear,
  tcgPicked,
  tcgStartFilters,
  tcgSummary,
  type TcgTrait
} from "./profiles";
import { SheetMenu, SheetScreen } from "./SheetMenu";

const MENU = "Menu";
const reset = () => tcgStartFilters();

/**
 * The TCG profile's filter: a short bar of its four traits and the card's
 * sequence. Everything fits in the bar, so there is no explorer on wide
 * screens; phones get the shared sheet with one screen per trait.
 *
 * The page brings its own count and cards, shown under the filters in use.
 */
export function TcgFilterBar({
  state,
  phone = false,
  actions,
  summary,
  results
}: {
  state: FilterState;
  /** The page previews a phone. */
  phone?: boolean;
  /** Buttons at the end of the bar, such as the daily cards. */
  actions?: ReactNode;
  summary?: ReactNode;
  results?: ReactNode;
}) {
  const { filters, setFilters } = state;
  const phoneScreen = usePhoneScreen();
  const compact = phone || phoneScreen;
  const [open, setOpen] = useState(false);
  const [pane, setPane] = useState(MENU);
  const [draft, setDraft] = useState<CollectionFilters>(filters);
  const draftState: FilterState = {
    ...state,
    filters: draft,
    setFilters: setDraft
  };
  const chosen = tcgChips(filters).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {compact ? (
          <FiltersButton
            chosen={chosen}
            onClick={() => {
              setDraft(cloneCollectionFilters(filters));
              setPane(MENU);
              setOpen(true);
            }}
          />
        ) : (
          <>
            {TCG_TRAITS.map((trait) => (
              <Popover
                key={trait.traitType}
                label={
                  trait.look === "glitter" &&
                  selectedValues(filters, trait.traitType).length === 1
                    ? glitterLabel(selectedValues(filters, trait.traitType)[0])
                    : trait.traitType
                }
                active={selectedValues(filters, trait.traitType).length}
                badge={trait.look !== "glitter"}
                width={trait.look === "swatches" ? "w-72" : "w-80"}
              >
                {() => <TcgChoices trait={trait} state={state} />}
              </Popover>
            ))}
            <Popover
              label={sequenceLabel(filters) ?? SEQUENCE}
              active={tcgPicked(filters, SEQUENCE)}
              badge={false}
              width="w-80"
            >
              {() => <SequencePicker state={state} />}
            </Popover>
          </>
        )}
        {actions && (
          <div className="ml-auto flex items-center gap-2">{actions}</div>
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
            <ActiveChips
              state={state}
              oneLine
              chipsOf={tcgChips}
              reset={reset}
            />
          </div>
        </div>
      ) : (
        <div className="flex min-h-7 flex-wrap items-center gap-x-4 gap-y-2">
          {summary}
          <ActiveChips state={state} chipsOf={tcgChips} reset={reset} />
        </div>
      )}
      {results}

      <FilterSheet
        open={open}
        onClosed={() => setOpen(false)}
        compact
        phoneScreen={phoneScreen}
        chosen={tcgChips(draft).length}
        chips={
          <ActiveChips
            state={draftState}
            clearAll={false}
            inSheet
            chipsOf={tcgChips}
            reset={reset}
          />
        }
        onClearAll={() => setDraft(reset())}
        showLabel="Show cards"
        onShow={() => setFilters(draft)}
      >
        {pane === MENU ? (
          <SheetMenu
            rows={TCG_PROFILE.menu.map((name) => ({
              name,
              summary: tcgSummary(draft, name),
              picked: tcgPicked(draft, name)
            }))}
            onOpen={setPane}
          />
        ) : (
          <SheetScreen
            title={pane}
            onBack={() => setPane(MENU)}
            onClear={
              tcgPicked(draft, pane) > 0
                ? () => setDraft(tcgClear(draft, pane))
                : undefined
            }
          >
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
              {pane === SEQUENCE ? (
                <SequencePicker state={draftState} />
              ) : (
                <TcgChoices
                  trait={TCG_TRAITS.find((item) => item.traitType === pane)!}
                  state={draftState}
                  roomy
                />
              )}
            </div>
          </SheetScreen>
        )}
      </FilterSheet>
    </div>
  );
}

/** One TCG trait's values to pick: a list, swatches, or glitter yes/no. */
function TcgChoices({
  trait,
  state,
  roomy = false
}: {
  trait: TcgTrait;
  state: FilterState;
  /** A phone screen: bigger targets. */
  roomy?: boolean;
}) {
  const { filters, setFilters } = state;
  const selected = selectedValues(filters, trait.traitType);
  const toggle = (value: string) =>
    setFilters(toggleTraitValue(filters, trait.traitType, value));

  if (trait.look === "glitter") {
    const options = [
      { value: undefined, label: "Any" },
      ...trait.values
        .slice()
        .reverse()
        .map((value) => ({ value, label: glitterLabel(value) }))
    ];
    const current = selected.length === 1 ? selected[0] : undefined;
    return (
      <div
        role="radiogroup"
        aria-label={trait.traitType}
        className="grid grid-cols-3 gap-1 rounded-2xl bg-line/50 p-1"
      >
        {options.map((option) => {
          const on = option.value === current;
          return (
            <button
              key={option.label}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() =>
                setFilters(
                  setTraitValues(
                    filters,
                    trait.traitType,
                    option.value ? [option.value] : []
                  )
                )
              }
              className={cn(
                "rounded-xl px-2 text-sm font-bold transition",
                roomy ? "h-12" : "h-9",
                on ? "bg-white text-ink shadow" : "text-muted hover:text-ink",
                FOCUS
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    );
  }

  if (trait.look === "swatches")
    return (
      <div
        role="group"
        aria-label={trait.traitType}
        className={cn(
          "grid gap-1",
          roomy ? "grid-cols-3 gap-3" : "grid-cols-3"
        )}
      >
        {trait.values.map((value) => {
          const on = selected.includes(value);
          return (
            <button
              key={value}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(value)}
              className={cn(
                "flex flex-col items-center gap-1.5 rounded-xl p-2",
                roomy && "border border-line py-3",
                on && roomy && "border-ink",
                FOCUS
              )}
            >
              <span
                className={cn(
                  "grid place-items-center rounded-full ring-1 ring-ink/15 transition",
                  roomy ? "h-11 w-11" : "h-9 w-9",
                  on && "ring-[3px] ring-ink ring-offset-2"
                )}
                style={{ background: swatch(value) }}
              >
                {on && (
                  <Check
                    aria-hidden="true"
                    size={16}
                    className="text-white drop-shadow"
                  />
                )}
              </span>
              <span className="text-xs font-semibold text-ink">{value}</span>
            </button>
          );
        })}
      </div>
    );

  return (
    <ul
      aria-label={trait.traitType}
      className={cn("grid grid-cols-2", roomy ? "gap-2" : "gap-1")}
    >
      {trait.values.map((value) => {
        const on = selected.includes(value);
        return (
          <li key={value}>
            <button
              type="button"
              aria-pressed={on}
              onClick={() => toggle(value)}
              className={cn(
                "flex w-full items-center gap-2 rounded-xl border px-3 text-left text-sm font-bold transition",
                roomy ? "h-12" : "h-9",
                on ? PILL_ON : PILL_OFF,
                FOCUS
              )}
            >
              <span className="min-w-0 flex-1 truncate">{value}</span>
              {on && <Check aria-hidden="true" size={14} />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * A card's place in its mint family: originals are sequence 0. Numbers are
 * applied when the field is left or Enter is pressed.
 */
function SequencePicker({ state }: { state: FilterState }) {
  const { filters, setFilters } = state;
  const originalOnly = Boolean(filters.originalOnly);
  const [min, setMin] = useState(filters.sequenceMin ?? "");
  const [max, setMax] = useState(filters.sequenceMax ?? "");
  useEffect(() => setMin(filters.sequenceMin ?? ""), [filters.sequenceMin]);
  useEffect(() => setMax(filters.sequenceMax ?? ""), [filters.sequenceMax]);

  const apply = () => {
    const from = sequenceNumber(min);
    const to = sequenceNumber(max);
    const reversed = from !== "" && to !== "" && Number(from) > Number(to);
    setFilters({
      ...filters,
      sequenceMin: reversed ? to : from,
      sequenceMax: reversed ? from : to
    });
  };

  return (
    <div className="space-y-3">
      <button
        type="button"
        role="switch"
        aria-checked={originalOnly}
        onClick={() =>
          setFilters({
            ...filters,
            originalOnly: !originalOnly,
            sequenceMin: "",
            sequenceMax: ""
          })
        }
        className={cn(
          "flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-line/40",
          FOCUS
        )}
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-ink">
            Originals only
          </span>
          <span className="block text-xs text-muted">
            The first card of each family, sequence 0
          </span>
        </span>
        <span
          aria-hidden="true"
          className={cn(
            "relative h-5 w-9 shrink-0 rounded-full transition",
            originalOnly ? "bg-ink" : "bg-line"
          )}
        >
          <span
            className={cn(
              "absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all",
              originalOnly ? "left-[18px]" : "left-0.5"
            )}
          />
        </span>
      </button>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          apply();
        }}
      >
        <fieldset
          disabled={originalOnly}
          className="grid grid-cols-2 gap-2 px-2 disabled:opacity-50"
        >
          <legend className="mb-1 text-xs font-bold text-muted">
            Sequence number
          </legend>
          {(
            [
              ["From", min, setMin, "0"],
              ["To", max, setMax, "Any"]
            ] as const
          ).map(([label, value, set, placeholder]) => (
            <label key={label} className="text-xs font-semibold text-muted">
              {label}
              <input
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                aria-label={`Sequence ${label.toLowerCase()}`}
                value={value}
                placeholder={placeholder}
                onChange={(event) => set(event.target.value)}
                onBlur={apply}
                className="mt-1 h-10 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink outline-none focus:border-badge focus:ring-2 focus:ring-badge/20"
              />
            </label>
          ))}
        </fieldset>
      </form>
      <p className="px-2 text-xs text-muted">
        For one sequence, enter the same number twice.
      </p>
    </div>
  );
}
