import { ToggleGroup } from "#/components/ui/toggle-group.tsx";

// One choice out of a few, always set: periods (1M 3M YTD 1Y All), view switches, the theme
// (DESIGN.md, Segmented control). Built on the `segmented` ToggleGroup, which on its own lets a
// press clear the selection and speaks in arrays; this holds exactly one value. Its options are
// plain `ToggleGroupItem`s.

interface SegmentedControlProps<Value extends string> extends Omit<
  React.ComponentProps<typeof ToggleGroup<Value>>,
  "value" | "defaultValue" | "onValueChange" | "multiple" | "variant"
> {
  value: Value;
  onValueChange: (value: Value) => void;
}

function SegmentedControl<Value extends string>({
  value,
  onValueChange,
  size = "sm",
  ...props
}: SegmentedControlProps<Value>) {
  return (
    <ToggleGroup<Value>
      variant="segmented"
      size={size}
      value={[value]}
      onValueChange={(next: Value[]) => {
        // Pressing the selected item would empty the group: keep the current value instead.
        const [picked] = next;
        if (picked !== undefined) onValueChange(picked);
      }}
      {...props}
    />
  );
}

export { SegmentedControl };
export type { SegmentedControlProps };
