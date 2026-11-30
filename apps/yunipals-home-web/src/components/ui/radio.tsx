import { cva, type VariantProps } from "class-variance-authority";
import {
  forwardRef,
  type ComponentPropsWithoutRef,
  type ReactNode
} from "react";

import { cn } from "@/lib/utils";

const radioVariants = cva(
  "inline-flex cursor-pointer items-center gap-2 text-sm font-bold has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50",
  {
    variants: {
      variant: {
        default: "text-ink",
        pill: "rounded-full px-5 py-2 text-grape has-[:checked]:bg-grape has-[:checked]:text-white has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-grape"
      }
    },
    defaultVariants: { variant: "default" }
  }
);

interface RadioProps
  extends Omit<ComponentPropsWithoutRef<"input">, "type" | "children">,
    VariantProps<typeof radioVariants> {
  children: ReactNode;
}

// Keep the label and native input together for a consistent click target and
// cursor, while retaining the browser's radio-group keyboard behavior.
export const Radio = forwardRef<HTMLInputElement, RadioProps>(function Radio(
  { children, className, variant, ...props },
  ref
) {
  return (
    <label className={cn(radioVariants({ variant }), className)}>
      <input
        {...props}
        ref={ref}
        type="radio"
        className={cn(
          "cursor-pointer disabled:cursor-not-allowed",
          variant === "pill"
            ? "sr-only"
            : "h-4 w-4 shrink-0 accent-grape focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-grape"
        )}
      />
      {children}
    </label>
  );
});
Radio.displayName = "Radio";
