import { cn } from "cn"

const SIZES = { sm: 20, md: 32, lg: 48, xl: 72, hero: 128 } as const

export interface BarryAvatarProps {
  size?: keyof typeof SIZES
  /** idle = occasional blink; reading = eyes scan side to side. */
  state?: "idle" | "reading"
  /** Hide from assistive tech when a visible "Barry" label sits next to it. */
  decorative?: boolean
  className?: string
}

/**
 * Barry, the AI paralegal owl. Inline SVG, Barry-only colours.
 * All motion is `motion-safe:` so prefers-reduced-motion keeps him still.
 */
export function BarryAvatar({ size = "md", state = "idle", decorative = false, className }: BarryAvatarProps) {
  const px = SIZES[size]
  const eyes = state === "reading" ? "motion-safe:animate-barry-read" : ""
  // Base transform keeps lids open when motion is reduced; the keyframe animates `transform` too.
  const lid = "origin-center [transform-box:fill-box] [transform:scaleY(0)] motion-safe:animate-barry-blink"

  return (
    <svg
      viewBox="0 0 32 32"
      width={px}
      height={px}
      className={cn("shrink-0", className)}
      role={decorative ? undefined : "img"}
      aria-hidden={decorative || undefined}
      aria-label={decorative ? undefined : state === "reading" ? "Barry is reading" : "Barry"}
      focusable="false"
    >
      {/* body with ear tufts */}
      <path
        d="M7.2 9.4 8.6 3.2l4.6 4.2c1.8-.6 3.8-.6 5.6 0l4.6-4.2 1.4 6.2c2.2 2.6 3.2 5.8 3 9.4-.4 6.4-5.4 10.2-11.8 10.2S4.6 25.2 4.2 18.8c-.2-3.6.8-6.8 3-9.4Z"
        fill="var(--barry-fill)"
        stroke="var(--barry)"
        strokeWidth=".7"
        strokeLinejoin="round"
      />
      {/* face disc */}
      <path
        d="M16 8.6c4.6 0 8.6 2.8 8.6 6.6 0 3.4-2.6 5.4-5.4 5.8L16 23.2 12.8 21c-2.8-.4-5.4-2.4-5.4-5.8 0-3.8 4-6.6 8.6-6.6Z"
        fill="var(--barry-face)"
      />
      {/* eyes */}
      <circle cx="12.2" cy="15" r="3.6" fill="var(--barry-eye)" stroke="var(--barry)" strokeWidth=".7" />
      <circle cx="19.8" cy="15" r="3.6" fill="var(--barry-eye)" stroke="var(--barry)" strokeWidth=".7" />
      <g className={eyes}>
        <circle cx="12.2" cy="15.2" r="1.7" fill="var(--ink)" />
        <circle cx="19.8" cy="15.2" r="1.7" fill="var(--ink)" />
        <circle cx="12.8" cy="14.5" r=".5" fill="var(--barry-eye)" />
        <circle cx="20.4" cy="14.5" r=".5" fill="var(--barry-eye)" />
      </g>
      {/* eyelids (blink) */}
      <circle cx="12.2" cy="15" r="3.9" fill="var(--barry-fill)" className={lid} />
      <circle cx="19.8" cy="15" r="3.9" fill="var(--barry-fill)" className={lid} />
      {/* beak */}
      <path d="M14.9 18.6h2.2L16 20.9Z" fill="var(--barry)" />
      {/* chest feathers */}
      <path
        d="M11.6 24.6c.6.7 1.4.7 2 0M15 25.6c.6.7 1.4.7 2 0M18.4 24.6c.6.7 1.4.7 2 0"
        fill="none"
        stroke="var(--barry)"
        strokeWidth=".8"
        strokeLinecap="round"
        opacity=".7"
      />
    </svg>
  )
}
