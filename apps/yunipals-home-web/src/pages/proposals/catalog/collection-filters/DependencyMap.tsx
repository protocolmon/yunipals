import { useDeferredValue, useMemo, useState } from "react";
import {
  ArrowRight,
  Check,
  CircleHelp,
  OctagonX,
  Search,
  SplitSquareHorizontal
} from "lucide-react";

import { ChainLogo } from "@/components/ui/ChainLogo";
import { formatInteger } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  BABY_SPECIES,
  DEPENDENCIES,
  VALUE_RULES,
  MAP_CHECKED,
  SHARED_LOOKS,
  SIGNATURE_LOOKS,
  type Availability
} from "@/components/collection-filters/dependencies";
import { FOCUS } from "@/components/collection-filters/parts";
import { groupByVersion } from "@/components/collection-filters/versions";
import {
  MATRIX_COLUMNS,
  MATRIX_SAMPLE,
  TYPE_ROWS,
  type MatrixColumn,
  type TypeRow
} from "@/components/collection-filters/typeMatrix";

const AVAILABILITY: Record<
  Availability,
  { label: string; icon: typeof Check; className: string }
> = {
  yes: {
    label: "Applies",
    icon: Check,
    className: "bg-success/15 text-success"
  },
  some: {
    label: "Some have it",
    icon: SplitSquareHorizontal,
    className: "bg-lavender/60 text-grape"
  },
  no: {
    label: "Does not apply",
    icon: OctagonX,
    className: "bg-red-50 text-red-600"
  },
  unchecked: {
    label: "Question: not known yet",
    icon: CircleHelp,
    className: "bg-ethereum/10 text-ethereum"
  }
};

/** The marks the matrix uses: a property applies to a Type, or not, or not known yet. */
const MATRIX_MARKS: Availability[] = ["yes", "no", "unchecked"];

const ORDERS = {
  version: "By version",
  name: "A–Z",
  total: "Most Yunipals",
  questions: "Most questions"
} as const;
type Order = keyof typeof ORDERS;

const questions = (row: TypeRow) =>
  Object.values(row.cells).filter(([is]) => is === "unchecked").length;

/**
 * How the filters depend on each other: every Type against every property,
 * then the rules found so far. A map for discussion: the filters do not
 * follow it yet.
 */
export function DependencyMap() {
  return (
    <section aria-labelledby="dependencies" className="mt-14">
      <p className="text-xs font-bold uppercase tracking-wider text-grape">
        Research · stage 2
      </p>
      <h2 id="dependencies" className="mt-1 font-display text-2xl text-ink">
        How the filters depend on each other
      </h2>
      <p className="mt-2 max-w-3xl text-[15px] leading-relaxed text-ink/80">
        Some choices rule others out: an Exomon is never a First edition, and
        only The Dancefloor and MEME Unipangolin have a Sound. The matrix below
        shows which properties each of the {TYPE_ROWS.length} Types has. Cells
        marked with a question are not settled yet.
      </p>

      <PropertyMatrix />
      <SignatureLooks />
      <BabySpecies />
      <ValueRules />

      <h3 className="mt-8 text-sm font-bold text-ink">
        Dependencies found so far
      </h3>
      <ol className="mt-2 grid gap-2 md:grid-cols-2">
        {DEPENDENCIES.map((dependency) => (
          <li
            key={`${dependency.when}|${dependency.then}`}
            className="rounded-2xl border border-line bg-white p-3 text-sm"
          >
            <span className="font-bold text-ink">{dependency.when}</span>
            <span className="mt-1 flex items-start gap-1.5 text-ink/80">
              <ArrowRight
                aria-hidden="true"
                size={14}
                className="mt-0.5 shrink-0 text-grape"
              />
              {dependency.then}
            </span>
            {dependency.stated && (
              <span className="mt-2 block text-xs font-semibold text-grape">
                From the research
              </span>
            )}
            {dependency.differs && (
              <span className="mt-1 block rounded-xl bg-ethereum/5 px-2.5 py-1.5 text-xs text-ink/80">
                <span className="font-bold text-ink">In today's data: </span>
                {dependency.differs}
              </span>
            )}
          </li>
        ))}
      </ol>
      <p className="mt-4 text-xs text-muted">
        Read from the Yunipals indexer on {MAP_CHECKED}, Base included. The
        filters above follow these dependencies: every Type can have what the
        matrix shows for it and what these rules say, and what other choices
        rule out folds away.
      </p>
    </section>
  );
}

const sharedValues = new Set(
  SHARED_LOOKS.map((look) => `${look.property}:${look.value}`)
);

/** Types with a Color and Background of their own, and the values Types share. */
function SignatureLooks() {
  return (
    <>
      <h3 className="mt-8 text-sm font-bold text-ink">Signature looks</h3>
      <p className="mt-1 max-w-3xl text-sm text-ink/80">
        {SIGNATURE_LOOKS.length} Types come in one Color on one Background,
        which no other Type has, apart from the shared values below. From the
        research, checked against the indexer.
      </p>
      <div
        role="region"
        aria-label="Signature looks"
        tabIndex={0}
        className={cn(
          "relative mt-3 max-h-[60vh] overflow-auto overscroll-contain rounded-card border border-line bg-white",
          FOCUS
        )}
      >
        <table className="w-full min-w-[640px] border-separate border-spacing-0 text-left text-sm">
          <thead>
            <tr className="text-xs text-ink">
              {["Type", "Color", "Background"].map((label, index) => (
                <th
                  key={label}
                  scope="col"
                  className={cn(
                    "sticky top-0 z-20 border-b border-line bg-white px-3 py-2 font-bold",
                    index === 0 && "left-0 z-30 border-r"
                  )}
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {SIGNATURE_LOOKS.map((look) => (
              <tr key={look.type} className="group">
                <th
                  scope="row"
                  className="sticky left-0 z-10 border-b border-r border-line bg-white px-3 py-2 align-top font-bold text-ink group-hover:bg-canvas"
                >
                  {look.type}
                  {look.listed && (
                    <span className="mt-0.5 block text-xs font-normal text-ethereum">
                      {look.listed}
                    </span>
                  )}
                </th>
                <LookCell property="Color" value={look.color} />
                <LookCell property="Background" value={look.background} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h4 className="mt-4 text-xs font-bold uppercase tracking-wider text-muted">
        Shared by more than one Type
      </h4>
      <ul className="mt-2 grid gap-2 md:grid-cols-2">
        {SHARED_LOOKS.map((look) => (
          <li
            key={`${look.property}:${look.value}`}
            className="rounded-2xl border border-line bg-white p-3 text-sm"
          >
            <span className="font-bold text-ink">
              {look.property}: {look.value}
            </span>
            <span className="tabular-nums text-muted">
              {" "}
              · {formatInteger(look.total)}
            </span>
            <span className="mt-1 block text-ink/80">{look.types}</span>
            {look.open && (
              <span className="mt-1 flex items-center gap-1.5 text-xs text-ethereum">
                <AvailabilityMark is="unchecked" />
                {look.open}
              </span>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

/** Which Types are baby species, from the research. */
function BabySpecies() {
  return (
    <>
      <h3 className="mt-8 text-sm font-bold text-ink">Baby species</h3>
      <p className="mt-1 max-w-3xl text-sm text-ink/80">
        From the research, checked against the indexer.
      </p>
      <ul className="mt-3 grid gap-3 md:grid-cols-3">
        {BABY_SPECIES.map((group) => (
          <li
            key={group.title}
            className="rounded-card border border-line bg-white p-4"
          >
            <p className="flex items-baseline justify-between gap-2">
              <span className="font-bold text-ink">{group.title}</span>
              <span className="text-sm tabular-nums text-muted">
                {group.types.length} · {formatInteger(group.total)}
              </span>
            </p>
            <ul className="mt-2 space-y-0.5 text-sm text-ink/80">
              {group.types.map((type) => (
                <li key={type}>{type}</li>
              ))}
            </ul>
            {group.note && (
              <p className="mt-2 text-xs text-muted">{group.note}</p>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

/** Colors, Horns and Backgrounds that only certain Types have. */
function ValueRules() {
  return (
    <>
      <h3 className="mt-8 text-sm font-bold text-ink">
        Colors, Horns and Backgrounds that belong to certain Types
      </h3>
      <p className="mt-1 max-w-3xl text-sm text-ink/80">
        From the research, checked against the indexer. Exact means the Types'
        Yunipals add up to the value's whole count.
      </p>
      <div className="relative mt-3 overflow-x-auto rounded-card border border-line bg-white">
        <table className="w-full min-w-[720px] border-separate border-spacing-0 text-left text-sm">
          <thead>
            <tr className="text-xs text-ink">
              {["Value", "Only for", "Yunipals", "Check"].map((label) => (
                <th
                  key={label}
                  scope="col"
                  className="border-b border-line px-3 py-2 font-bold"
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {VALUE_RULES.map((rule) => (
              <tr key={rule.values.join()}>
                <th
                  scope="row"
                  className="border-b border-line px-3 py-2 align-top font-bold text-ink"
                >
                  <span className="block text-[11px] font-semibold uppercase tracking-wider text-muted">
                    {rule.property}
                  </span>
                  {rule.values.join(", ")}
                </th>
                <td className="border-b border-line px-3 py-2 align-top text-ink/80">
                  {rule.types}
                  {rule.note && (
                    <span className="mt-0.5 block text-xs text-muted">
                      {rule.note}
                    </span>
                  )}
                  {rule.stated && (
                    <span className="mt-1 block text-xs font-semibold text-grape">
                      From the research
                    </span>
                  )}
                  {rule.differs && (
                    <span className="mt-1 block rounded-xl bg-ethereum/5 px-2.5 py-1.5 text-xs text-ink/80">
                      <span className="font-bold text-ink">
                        In today's data:{" "}
                      </span>
                      {rule.differs}
                    </span>
                  )}
                </td>
                <td className="border-b border-line px-3 py-2 align-top tabular-nums text-ink/80">
                  {formatInteger(rule.total)}
                </td>
                <td className="border-b border-line px-3 py-2 align-top">
                  <span className="flex items-start gap-1.5 text-xs text-ink/80">
                    <AvailabilityMark
                      is={rule.exact ? "yes" : rule.open ? "unchecked" : "some"}
                    />
                    {rule.exact ? "Exact" : (rule.open ?? "Part of them")}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function LookCell({
  property,
  value
}: {
  property: "Color" | "Background";
  value: string;
}) {
  const shared = sharedValues.has(`${property}:${value}`);
  return (
    <td className="border-b border-line px-3 py-2 align-top text-ink/80 group-hover:bg-canvas">
      {value}
      {shared && (
        <span className="ml-2 rounded-full bg-lavender/60 px-2 py-0.5 text-[11px] font-bold text-grape">
          Shared
        </span>
      )}
    </td>
  );
}

/** Every Type against every property, with its header row and Type column fixed. */
function PropertyMatrix() {
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState<Order>("version");
  const search = useDeferredValue(query.trim().toLowerCase());

  // By version (the default) the rows come in sections; other orders drop them.
  const sections = useMemo(() => {
    const found = TYPE_ROWS.filter((row) =>
      row.type.toLowerCase().includes(search)
    );
    if (order === "version")
      return groupByVersion(found, (row) => row.type).map((group) => ({
        name: group.name as string | undefined,
        rows: group.items
      }));
    const sorted = [...found].sort((a, b) => {
      if (order === "total") return b.total - a.total;
      if (order === "questions") return questions(b) - questions(a);
      return a.type.localeCompare(b.type);
    });
    return [{ name: undefined, rows: sorted }];
  }, [search, order]);
  const shown = sections.reduce((sum, section) => sum + section.rows.length, 0);

  const open = useMemo(
    () => TYPE_ROWS.reduce((sum, row) => sum + questions(row), 0),
    []
  );

  return (
    <>
      <div className="mt-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-ink">
            Every Type and its properties
          </h3>
          <p className="text-xs text-muted">
            {TYPE_ROWS.length} Types · {MATRIX_COLUMNS.length} columns ·{" "}
            {formatInteger(open)} questions
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative">
            <span className="sr-only">Find a Type</span>
            <Search
              aria-hidden="true"
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
            />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Find a Type"
              className={cn(
                "h-9 w-48 rounded-full border border-line bg-white pl-8 pr-3 text-sm text-ink placeholder:text-muted",
                FOCUS
              )}
            />
          </label>
          <div
            role="group"
            aria-label="Order Types by"
            className="flex rounded-full border border-line bg-white p-0.5"
          >
            {(Object.keys(ORDERS) as Order[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={order === key}
                onClick={() => setOrder(key)}
                className={cn(
                  "rounded-full px-3 py-1.5 text-xs font-bold",
                  FOCUS,
                  order === key ? "bg-ink text-white" : "text-muted"
                )}
              >
                {ORDERS[key]}
              </button>
            ))}
          </div>
        </div>
      </div>

      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1" aria-label="Legend">
        {MATRIX_MARKS.map((key) => (
          <li
            key={key}
            className="flex items-center gap-1.5 text-xs text-muted"
          >
            <AvailabilityMark is={key} />
            {AVAILABILITY[key].label}
          </li>
        ))}
      </ul>

      <div
        role="region"
        aria-label="Types and their properties"
        tabIndex={0}
        className={cn(
          "relative mt-3 max-h-[75vh] overflow-auto overscroll-contain rounded-card border border-line bg-white",
          FOCUS
        )}
      >
        <table className="border-separate border-spacing-0 text-left text-xs">
          <thead>
            <tr>
              <th
                scope="col"
                className="sticky left-0 top-0 z-30 min-w-56 border-b border-r border-line bg-white px-3 py-2 align-bottom font-bold text-ink"
              >
                Type
              </th>
              {MATRIX_COLUMNS.map((column) => (
                <th
                  key={column.id}
                  scope="col"
                  title={column.hint}
                  className="sticky top-0 z-20 min-w-28 border-b border-line bg-white px-3 py-2 align-bottom font-bold text-ink"
                >
                  <span className="block text-[10px] uppercase tracking-wider text-muted">
                    {column.group}
                  </span>
                  <span className="flex items-center gap-1.5">
                    {column.chain && (
                      <ChainLogo
                        chainId={column.chain}
                        className="h-3.5 w-3.5"
                      />
                    )}
                    {column.label}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          {sections.map((section) => (
            <tbody key={section.name ?? "all"}>
              {section.name && (
                <tr>
                  <th
                    scope="rowgroup"
                    className="sticky left-0 z-10 border-b border-r border-line bg-lavender px-3 py-2 text-left text-[11px] font-bold uppercase tracking-wider text-ink"
                  >
                    {section.name}
                    <span className="font-semibold text-ink/60">
                      {" "}
                      · {section.rows.length}
                    </span>
                  </th>
                  <td
                    colSpan={MATRIX_COLUMNS.length}
                    className="border-b border-line bg-lavender"
                  />
                </tr>
              )}
              {section.rows.map((row) => (
                <tr key={row.type} className="group">
                  <th
                    scope="row"
                    className="sticky left-0 z-10 border-b border-r border-line bg-white px-3 py-2 align-top font-bold text-ink group-hover:bg-canvas"
                  >
                    {row.type}
                  </th>
                  {MATRIX_COLUMNS.map((column) => (
                    <MatrixCellView key={column.id} column={column} row={row} />
                  ))}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
        {shown === 0 && (
          <p className="sticky left-0 p-4 text-sm text-muted">
            No Type matches “{query}”.
          </p>
        )}
      </div>
      <p className="mt-2 text-xs text-muted">
        A check means the property applies to the Type: at least some of its
        Yunipals have it, on any chain, Base included. Lists show every value
        seen in a sample of up to {MATRIX_SAMPLE} Yunipals of the Type on each
        chain, plus the research rules. Colors, Horns and Backgrounds follow one
        order in every row, most Yunipals in the whole collection first, so rows
        compare at a glance. Where the sample cannot rule a property out, the
        cell is a question.
      </p>
    </>
  );
}

function MatrixCellView({
  column,
  row
}: {
  column: MatrixColumn;
  row: TypeRow;
}) {
  const [is, note] = row.cells[column.id] ?? ["unchecked"];
  return (
    <td className="border-b border-line px-3 py-2 align-top group-hover:bg-canvas">
      <span className="flex w-max max-w-56 items-start gap-1.5">
        <AvailabilityMark is={is} />
        <span className="text-ink/80">
          <span className="sr-only">{AVAILABILITY[is].label}. </span>
          {note}
        </span>
      </span>
    </td>
  );
}

function AvailabilityMark({ is }: { is: Availability }) {
  const { icon: Icon, className } = AVAILABILITY[is];
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid h-4 w-4 shrink-0 place-items-center rounded-full",
        className
      )}
    >
      <Icon size={10} strokeWidth={3} />
    </span>
  );
}
