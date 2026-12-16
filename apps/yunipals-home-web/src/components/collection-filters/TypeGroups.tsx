import { useState, type ReactNode } from "react";

import { formatInteger } from "@/lib/format";
import { cn } from "@/lib/utils";
import { FOCUS, PILL, PILL_OFF, PILL_ON } from "./parts";

type Item = { value: string; count: number };
type Group = { name: string; items: Item[] };

const GRID =
  "grid grid-cols-1 gap-1.5 [@container_(min-width:560px)]:grid-cols-2 [@container_(min-width:900px)]:grid-cols-3";

const typesLabel = (count: number) =>
  `${count} ${count === 1 ? "Type" : "Types"}`;
const yunipals = (group: Group) =>
  formatInteger(group.items.reduce((sum, item) => sum + item.count, 0));

/**
 * The Types by category: a row of category tabs over the list. "All" shows
 * every category under a small heading; a category shows only its Types,
 * with a "Select all" for the whole category. Nothing sticks while the list
 * scrolls.
 */
export function TypeGroups({
  compact = false,
  tab: chosen,
  groups,
  counts,
  limit,
  selected,
  onSelect,
  renderItem,
  listClassName
}: {
  /** On phones the category tabs are smaller, so they take fewer rows. */
  compact?: boolean;
  /**
   * The category shown, where the caller picks it with a control of its
   * own, such as a phone's select; the tabs row is then left out.
   */
  tab?: string;
  groups: Group[];
  counts: boolean;
  limit?: number;
  selected: readonly string[];
  onSelect: (values: string[]) => void;
  renderItem: (item: Item) => ReactNode;
  listClassName?: string;
}) {
  const [own, setTab] = useState("All");
  const tab = chosen ?? own;
  // A search can leave the open category empty: "All" then shows the matches.
  const current = groups.find((group) => group.name === tab);
  const picked = (group: Group) =>
    group.items.filter((item) => selected.includes(item.value)).length;

  return (
    <div>
      {chosen === undefined && (
        <div
          role="group"
          aria-label="Categories"
          className="mb-3 flex flex-wrap gap-1.5"
        >
          {[{ name: "All", items: [] as Item[] }, ...groups].map((group) => {
            const on = (current?.name ?? "All") === group.name;
            const count = group.name === "All" ? 0 : picked(group);
            return (
              <button
                key={group.name}
                type="button"
                aria-pressed={on}
                onClick={() => setTab(group.name)}
                className={cn(
                  PILL,
                  compact ? "h-7 px-2.5 text-xs" : "h-8 px-3",
                  on ? PILL_ON : PILL_OFF
                )}
              >
                {group.name}
                {count > 0 && (
                  <span
                    className={cn(
                      "rounded-full px-1.5 text-[10px]",
                      on ? "bg-white text-ink" : "bg-ink text-white"
                    )}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
      <div className={cn("overflow-y-auto pr-1", listClassName)}>
        {current ? (
          <CategoryView
            group={current}
            counts={counts}
            limit={limit}
            selected={selected}
            onSelect={onSelect}
            renderItem={renderItem}
          />
        ) : (
          <div className="space-y-4">
            {groups.map((group) => (
              <section key={group.name} aria-label={group.name}>
                <h4 className="mb-1.5 text-xs font-bold text-muted">
                  {group.name}
                </h4>
                <ul className={GRID}>{group.items.map(renderItem)}</ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** One category's Types, with its counts and "Select all". */
function CategoryView({
  group,
  counts,
  limit,
  selected,
  onSelect,
  renderItem
}: {
  group: Group;
  counts: boolean;
  limit?: number;
  selected: readonly string[];
  onSelect: (values: string[]) => void;
  renderItem: (item: Item) => ReactNode;
}) {
  const names = group.items.map((item) => item.value);
  const combined = [...new Set([...selected, ...names])];
  const all = combined.length === selected.length;
  const tooMany = limit !== undefined && combined.length > limit;
  return (
    <section aria-label={group.name}>
      <div className="mb-2 flex items-center gap-3">
        <p className="text-xs text-muted">
          {typesLabel(group.items.length)}
          {counts && ` · ${yunipals(group)} Yunipals`}
        </p>
        <button
          type="button"
          aria-pressed={all}
          disabled={tooMany}
          title={
            tooMany ? `Choose up to ${limit} values per trait.` : undefined
          }
          aria-label={`${all ? "Clear" : "Select all"} ${group.name}`}
          onClick={() =>
            onSelect(
              all ? selected.filter((name) => !names.includes(name)) : combined
            )
          }
          className={cn(
            "ml-auto shrink-0 rounded-full text-xs font-bold text-muted hover:text-ink disabled:opacity-50",
            FOCUS
          )}
        >
          {all ? "Clear" : "Select all"}
        </button>
      </div>
      <ul className={GRID}>{group.items.map(renderItem)}</ul>
    </section>
  );
}
