import * as React from "react"
import { cn } from "cn"

// dir="auto" by default: inputs can hold Arabic user content.
function Input({ className, type, dir = "auto", ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      dir={dir}
      data-slot="input"
      className={cn(
        "h-10 w-full min-w-0 rounded-lg border border-line-strong bg-surface px-3 text-[15px] text-ink transition-colors placeholder:text-ink-muted focus-visible:border-ring focus-visible:outline-offset-1 disabled:cursor-not-allowed disabled:bg-paper-deep disabled:opacity-60 aria-invalid:border-danger aria-invalid:focus-visible:outline-danger",
        className
      )}
      {...props}
    />
  )
}

export { Input }
