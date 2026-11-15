import { useId } from "react"
import { cn } from "cn"

const SIZES = { sm: 20, md: 32, lg: 48, xl: 72, hero: 128 } as const

export interface BarryAvatarProps {
  size?: keyof typeof SIZES
  /** idle = slow blink + occasional wave; reading = eyes look side to side + green scan line; asleep = eyes closed, still. */
  state?: "idle" | "reading" | "asleep"
  /** Hide from assistive tech when a visible "Barry" label sits next to it. */
  decorative?: boolean
  className?: string
}

const BODY = "M18 8H40L50 18V58a4 4 0 0 1-4 4H18a4 4 0 0 1-4-4V12a4 4 0 0 1 4-4Z"

/**
 * Barry, the AI paralegal: a friendly paper character with a cedar tree on his belly.
 * Inline SVG. All motion is `motion-safe:` so prefers-reduced-motion keeps him still.
 */
export function BarryAvatar({ size = "md", state = "idle", decorative = false, className }: BarryAvatarProps) {
  const px = SIZES[size]
  const clipId = useId()
  const reading = state === "reading"
  const asleep = state === "asleep"
  const box = "[transform-box:fill-box] origin-center"

  return (
    <svg
      viewBox="-6 0 76 76"
      width={px}
      height={px}
      className={cn("shrink-0", className)}
      role={decorative ? undefined : "img"}
      aria-hidden={decorative || undefined}
      aria-label={decorative ? undefined : reading ? "Barry is reading" : asleep ? "Barry is asleep" : "Barry"}
      focusable="false"
      fill="none"
      stroke="var(--ink)"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <defs>
        <clipPath id={clipId}>
          <path d={BODY} />
        </clipPath>
      </defs>

      {/* legs + feet */}
      <path d="M26 62v8M38 62v8" />
      <ellipse cx="23" cy="72" rx="5" ry="2.6" fill="var(--surface)" />
      <ellipse cx="41" cy="72" rx="5" ry="2.6" fill="var(--surface)" />

      {/* left arm, raised */}
      <path d="M14 38c-5 0-8-6-7-14" />
      <circle cx="7" cy="22" r="3" fill="var(--surface)" />
      {/* right arm, raised (waves when idle) */}
      <g className={cn("[transform-origin:50px_38px]", state === "idle" && "motion-safe:animate-barry-wave")}>
        <path d="M50 38c5 0 8-6 7-14" />
        <circle cx="57" cy="22" r="3" fill="var(--surface)" />
      </g>

      {/* body with folded top-right corner */}
      <path d={BODY} fill="var(--surface)" />
      <path d="M40 8v7a3 3 0 0 0 3 3h7" />

      {/* eyebrows */}
      <path d="M20 22.5q3.5-3 7 0M37 22.5q3.5-3 7 0" strokeWidth="1.8" />
      {/* eyes: closed when asleep; look side to side when reading; slow blink otherwise */}
      {asleep ? (
        <path d="M21 29.5q3 2.4 6 0M37 29.5q3 2.4 6 0" strokeWidth="1.8" />
      ) : (
        <g className={reading ? "motion-safe:animate-barry-read" : undefined}>
          <circle cx="24" cy="29" r="2.6" fill="var(--ink)" stroke="none" className={cn(box, "motion-safe:animate-barry-eyes")} />
          <circle cx="40" cy="29" r="2.6" fill="var(--ink)" stroke="none" className={cn(box, "motion-safe:animate-barry-eyes")} />
        </g>
      )}
      {/* smile */}
      <path d="M27.5 36q4.5 4 9 0" strokeWidth="1.8" />

      {/* cedar tree on the belly */}
      <path d="M32 40.5 25.5 49H29L23 56.5h18L35 49h3.5Z" fill="var(--barry-fill)" stroke="none" />
      <path d="M32 56.5v3.5" strokeWidth="2" />

      {/* scan line (reading only) */}
      {reading && (
        <g clipPath={`url(#${clipId})`} aria-hidden>
          <path d="M14 10h36" stroke="var(--barry-fill)" strokeWidth="1.6" className="motion-safe:animate-barry-scan" />
        </g>
      )}
    </svg>
  )
}
