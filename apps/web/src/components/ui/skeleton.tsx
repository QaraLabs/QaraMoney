import { cn } from "cn";

// QaraMoney: the raised surface pulses on a panel; reduced motion stops the pulse.
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn(
        "animate-pulse rounded-md bg-surface-raised motion-reduce:animate-none",
        className,
      )}
      {...props}
    />
  );
}

export { Skeleton };
