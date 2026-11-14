import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Slot } from "radix-ui"

// Focus styling comes from the global :focus-visible outline (globals.css).
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-transparent text-sm font-semibold whitespace-nowrap transition-[background-color,border-color,color,transform] duration-150 select-none active:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-danger [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        // Hierarchy: crimson (the one primary) > ink > outline > ghost.
        default: "bg-crimson text-white hover:bg-crimson-hover",
        secondary: "bg-ink text-paper hover:bg-ink/85 aria-expanded:bg-ink/85",
        outline:
          "border-ink/20 bg-surface text-ink hover:border-ink/45 hover:bg-paper aria-expanded:border-ink/45",
        ghost: "text-ink hover:bg-ink/[0.06] aria-expanded:bg-ink/[0.06]",
        destructive: "bg-danger-tint text-danger hover:bg-danger hover:text-white",
        link: "h-auto! px-0! font-medium text-ink underline decoration-ink/30 hover:decoration-ink",
      },
      size: {
        default: "h-10 px-4",
        sm: "h-8 gap-1.5 px-3",
        lg: "h-11 px-5 text-[15px]",
        icon: "size-10",
        "icon-sm": "size-8",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
