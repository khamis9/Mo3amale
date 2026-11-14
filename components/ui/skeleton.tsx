import { cn } from "cn"

/** Loading placeholder. Pulses only when motion is allowed. */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return <div aria-hidden data-slot="skeleton" className={cn("rounded-md bg-ink/[0.07] motion-safe:animate-pulse", className)} {...props} />
}

export { Skeleton }
