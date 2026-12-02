import { cn } from "cn";
import { Loader2Icon } from "lucide-react";

import { m } from "#/shared/i18n/messages.js";

// QaraMoney: the spinner names itself in the reader's language; pass `aria-label` for a more
// specific status ("Syncing"). Reduced motion stops the turn.
function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
  return (
    <Loader2Icon
      data-slot="spinner"
      role="status"
      aria-label={m.status_loading()}
      className={cn(
        "size-4 animate-spin text-muted-foreground motion-reduce:animate-none",
        className,
      )}
      {...props}
    />
  );
}

export { Spinner };
