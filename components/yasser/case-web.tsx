"use client"

import { useMemo } from "react"
import { cn } from "cn"
import { TOOL_GROUPS } from "@/lib/agent/tools/groups.ts"
import { C, layoutNodes, labelAt, PHASE_LABELS, polar, ringPath, RINGS, SIZE, SPOKE_LENGTH, spokeAngle, threadPath, type Point } from "./web-geometry"
import s from "./yasser.module.css"

/** One step of Barry's, as the web needs it. */
export interface WebStep {
  tool: string
  title: string
  why: string
  ok: boolean
}

export interface CaseWebProps {
  matter: { ref: string; client: string } | null
  steps: WebStep[]
  /** Barry is working on this assignment now: the last knot pulses. */
  live: boolean
  awake: boolean
  /** Index of the step to highlight (hovered in the path list), or null for the latest. */
  focus: number | null
  onFocus: (index: number | null) => void
}

const NODES = layoutNodes(TOOL_GROUPS)
const BY_TOOL = new Map(NODES.map((n) => [n.tool, n]))
const N = TOOL_GROUPS.length
const PAD = 96

/**
 * The case web: the matter at the centre, a spoke per phase of the work, every tool a knot,
 * and Barry's path through them as a green thread drawn step by step.
 * The SVG is a picture; the same path is listed as text beside it for keyboard and screen readers.
 */
export function CaseWeb({ matter, steps, live, awake, focus, onFocus }: CaseWebProps) {
  // The path: centre, then each step's knot in order (a tool the web doesn't know is skipped).
  const path = useMemo(() => {
    const pts: { at: Point; step: number }[] = [{ at: { x: C, y: C }, step: -1 }]
    steps.forEach((st, i) => {
      const n = BY_TOOL.get(st.tool)
      if (n) pts.push({ at: n, step: i })
    })
    return pts
  }, [steps])

  const uses = useMemo(() => {
    const m = new Map<string, number[]>()
    steps.forEach((st, i) => m.set(st.tool, [...(m.get(st.tool) ?? []), i]))
    return m
  }, [steps])

  const shown = focus ?? (steps.length ? steps.length - 1 : null)
  const shownTool = shown !== null ? steps[shown]?.tool : undefined
  const phasesUsed = new Set(steps.map((st) => BY_TOOL.get(st.tool)?.phase).filter(Boolean))

  return (
    <svg
      // A margin around the web so the phase names at the rim are never cut off.
      viewBox={`${-PAD} ${-PAD / 3} ${SIZE + 2 * PAD} ${SIZE + (2 * PAD) / 3}`}
      className={cn("h-auto w-full max-w-[600px] transition-opacity duration-700", !awake && "opacity-40 grayscale")}
      role="img"
      aria-label={
        matter
          ? `The web of Barry's work on ${matter.ref}: ${steps.length} step${steps.length === 1 ? "" : "s"} across ${phasesUsed.size} of ${N} phases.`
          : "The web of Barry's work. No matter is open."
      }
      onMouseLeave={() => onFocus(null)}
    >
      {/* Silk: spokes and sagging rings. Drawn in when Barry wakes up. */}
      <g fill="none" stroke="var(--line)" strokeWidth="1.2" key={awake ? "awake" : "asleep"}>
        {TOOL_GROUPS.map((g, i) => {
          const end = polar(SPOKE_LENGTH, spokeAngle(i, N))
          return (
            <line
              key={g.name}
              x1={C}
              y1={C}
              x2={end.x}
              y2={end.y}
              pathLength={1}
              stroke={phasesUsed.has(g.name) ? "var(--line-strong)" : "var(--line)"}
              className={awake ? s.draw : undefined}
              style={{ animationDelay: `${i * 70}ms` }}
            />
          )
        })}
        {RINGS.map((r, i) => (
          <path key={r} d={ringPath(r, N)} pathLength={1} className={awake ? s.draw : undefined} style={{ animationDelay: `${350 + i * 110}ms` }} />
        ))}
      </g>

      {/* Phase names at the rim. */}
      {TOOL_GROUPS.map((g, i) => {
        const a = spokeAngle(i, N)
        const at = polar(SPOKE_LENGTH + 30, a)
        const cos = Math.cos((a * Math.PI) / 180)
        return (
          <text
            key={g.name}
            x={at.x}
            y={at.y + 7}
            textAnchor={Math.abs(cos) < 0.25 ? "middle" : cos > 0 ? "start" : "end"}
            className={cn("text-[21px] font-semibold", phasesUsed.has(g.name) ? "fill-ink" : "fill-ink-muted")}
          >
            {PHASE_LABELS[g.name] ?? g.name}
          </text>
        )
      })}

      {/* Barry's thread, one segment per step: a new step draws its own segment. */}
      <g fill="none" stroke="var(--barry)" strokeWidth="3" strokeLinecap="round">
        {path.slice(1).map((p, i) => (
          <path
            key={`${i}-${p.step}`}
            d={threadPath(path[i].at, p.at)}
            pathLength={1}
            className={s.thread}
            // A step ahead of the highlighted one fades; a tool call that didn't work is a thinner, paler strand.
            opacity={shown !== null && p.step > shown ? 0.2 : steps[p.step]?.ok === false ? 0.45 : 1}
            strokeWidth={steps[p.step]?.ok === false ? 1.6 : undefined}
          />
        ))}
      </g>

      {/* Knots: every tool. Used ones grow and carry the number of the step that first used them. */}
      {NODES.map((n, i) => {
        const used = uses.get(n.tool)
        const lit = n.tool === shownTool
        const label = labelAt(n)
        if (!used) {
          return <circle key={n.tool} cx={n.x} cy={n.y} r={5} fill="var(--surface)" stroke="var(--line-strong)" strokeWidth="1.2" className={awake ? s.knot : undefined} style={{ animationDelay: `${600 + i * 18}ms` }} />
        }
        return (
          <g key={n.tool} className="cursor-default" onMouseEnter={() => onFocus(used[used.length - 1])}>
            {lit && live && <circle cx={n.x} cy={n.y} r={17} fill="var(--barry-fill)" className={s.pulse} />}
            <circle cx={n.x} cy={n.y} r={17} fill={lit ? "var(--barry)" : "var(--barry-tint)"} stroke="var(--barry)" strokeWidth="1.6" className={s.knot} />
            <text x={n.x} y={n.y + 6} textAnchor="middle" className={cn("text-[17px] font-bold tabular-nums", lit ? "fill-white" : "fill-barry")}>
              {used[0] + 1}
            </text>
            <text x={label.x} y={label.y} textAnchor={label.anchor} className={cn("text-[17px]", lit ? "fill-ink font-semibold" : "fill-ink-muted")}>
              {n.label}
              {used.length > 1 ? ` ×${used.length}` : ""}
            </text>
          </g>
        )
      })}

      {/* The matter: an ink file at the centre. */}
      <g className={awake ? s.knot : undefined}>
        <circle cx={C} cy={C} r={62} fill="var(--ink)" />
        <text x={C} y={C - 1} textAnchor="middle" className="fill-paper text-[17px] font-bold tabular-nums">
          {matter ? truncate(matter.ref, 11) : "No matter"}
        </text>
        <text x={C} y={C + 21} textAnchor="middle" className="fill-paper/70 text-[14px]">
          {matter ? truncate(matter.client, 14) : "open one"}
        </text>
      </g>
    </svg>
  )
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}
