import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import { COMPARE_BASES, type CompareBase } from "#/lib/compare.ts";
import { m } from "#/shared/i18n/messages.js";

// What the month is compared with (DESIGN.md, Overview and Breakdown), beside the month picker.

const labels: Record<CompareBase, () => string> = {
  previous: m.compare_previous,
  year: m.compare_year,
  average: m.compare_average,
  none: m.compare_none,
};

export function CompareSelect({
  base,
  onBaseChange,
  className,
}: {
  base: CompareBase;
  onBaseChange: (base: CompareBase) => void;
  className?: string;
}) {
  return (
    <Select
      items={COMPARE_BASES.map((value) => ({ value, label: labels[value]() }))}
      value={base}
      onValueChange={(next: string | null) => {
        const picked = COMPARE_BASES.find((b) => b === next);
        if (picked) onBaseChange(picked);
      }}
    >
      <SelectTrigger aria-label={m.compare_label()} className={className}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        <SelectGroup>
          {COMPARE_BASES.map((value) => (
            <SelectItem key={value} value={value}>
              {labels[value]()}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}
