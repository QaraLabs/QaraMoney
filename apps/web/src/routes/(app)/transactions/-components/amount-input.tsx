import { cn } from "cn";

// The editor's first field (DESIGN.md, Editor): a large amount that accepts math. Its own look,
// set like the display number of a screen, with the currency after it as amounts are written.
export function AmountInput({
  currency,
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "type" | "size"> & { currency: string }) {
  return (
    <div
      className={cn(
        "flex items-baseline gap-2 rounded-2xl px-2 ring-2 ring-transparent transition-colors duration-100 focus-within:ring-ring has-aria-invalid:ring-destructive",
        className,
      )}
    >
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        spellCheck={false}
        className="max-w-full min-w-[1ch] bg-transparent type-display tabular-nums text-foreground outline-none [field-sizing:content] placeholder:text-faint"
        {...props}
      />
      {/* The same size as the number, as in the previews, so the sign reads as part of it. */}
      <span className="shrink-0 type-display text-muted-foreground">{currency}</span>
    </div>
  );
}
