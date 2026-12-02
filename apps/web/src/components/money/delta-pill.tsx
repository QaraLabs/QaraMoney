import { Badge } from "#/components/ui/badge.tsx";

// A change against a previous period: `+6,7%` on a 12% tint of its money colour, full radius
// (DESIGN.md, Delta pill). The caller formats the figure and picks the tone by what the change
// means: more income or savings is good news, more spending is not, so the sign alone can't say.

type DeltaTone = "income" | "negative" | "savings" | "transfer" | "neutral";

interface DeltaPillProps extends Omit<React.ComponentProps<typeof Badge>, "variant"> {
  tone?: DeltaTone;
}

function DeltaPill({ tone = "neutral", ...props }: DeltaPillProps) {
  return <Badge variant={tone === "neutral" ? "secondary" : tone} {...props} />;
}

export { DeltaPill };
export type { DeltaPillProps, DeltaTone };
