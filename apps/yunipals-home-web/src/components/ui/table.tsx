import type { ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const tableVariants = cva(
  "overflow-x-auto rounded-2xl border [&_th]:px-3 [&_th]:py-3 [&_td]:px-3 [&_td]:py-3 [&_thead]:border-b [&_tbody_tr+tr]:border-t",
  {
    variants: {
      tone: {
        light:
          "border-line bg-white text-ink [&_thead]:border-line [&_thead]:bg-lavender/20 [&_tbody_tr+tr]:border-line",
        dark: "border-white/20 text-white [&_thead]:border-white/20 [&_thead]:bg-white/10 [&_tbody_tr+tr]:border-white/20"
      }
    },
    defaultVariants: { tone: "light" }
  }
);

type DataTableProps = VariantProps<typeof tableVariants> & {
  caption: string;
  headers: readonly [string, ...string[]];
  rows: readonly {
    key: string;
    label: ReactNode;
    values: readonly ReactNode[];
  }[];
  className?: string;
};

/** A row label followed by numeric comparison columns. */
export function DataTable({
  caption,
  headers,
  rows,
  tone,
  className
}: DataTableProps) {
  return (
    <div className={cn(tableVariants({ tone }), className)}>
      <table className="w-full text-left text-sm text-inherit">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {headers.map((header, i) => (
              <th
                key={header}
                scope="col"
                className={cn("font-semibold", i > 0 && "text-right")}
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ key, label, values }) => (
            <tr key={key}>
              <th scope="row" className="font-medium">
                {label}
              </th>
              {values.map((value, i) => (
                <td key={i} className="text-right tabular-nums">
                  {value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
