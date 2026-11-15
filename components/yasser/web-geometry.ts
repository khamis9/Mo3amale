// Geometry of the case web on /yasser: the matter at the centre, one spoke per phase of
// Barry's work (TOOL_GROUPS), his tools as knots on their spoke's sector, and silk rings
// that sag between spokes like a real web. Pure: positions only, no React.

export interface Phase {
  name: string
  tools: readonly string[]
}

export interface WebNode {
  tool: string
  label: string
  phase: string
  x: number
  y: number
  /** Degrees, clockwise from 3 o'clock. Decides which side the label sits on. */
  angle: number
}

export interface Point {
  x: number
  y: number
}

/** The SVG is SIZE x SIZE with the matter at (C, C). */
export const SIZE = 640
export const C = SIZE / 2
/** Silk rings, inner to outer. Knots sit on the two outer bands. */
export const RINGS = [64, 120, 176, 232] as const
export const SPOKE_LENGTH = 262
const KNOT_RADII = [150, 214] as const
/** Widest a phase's knots may fan out, in degrees: stays inside its 72° sector. */
const MAX_FAN = 50

export const PHASE_LABELS: Record<string, string> = {
  start: "Get oriented",
  understand: "Understand",
  assess: "Assess",
  research: "Research",
  report: "Report",
}

/** "read_document" -> "Read document". */
export function toolLabel(tool: string): string {
  const words = tool.replace(/_/g, " ")
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export function polar(r: number, deg: number): Point {
  const a = (deg * Math.PI) / 180
  return { x: C + r * Math.cos(a), y: C + r * Math.sin(a) }
}

/** The first spoke points straight up; the rest follow clockwise. */
export function spokeAngle(i: number, n: number): number {
  return -90 + (i * 360) / n
}

/** Every tool's knot: fanned around its phase's spoke, alternating bands so neighbours don't touch. */
export function layoutNodes(phases: readonly Phase[]): WebNode[] {
  return phases.flatMap((p, pi) => {
    const base = spokeAngle(pi, phases.length)
    const k = p.tools.length
    const step = k > 1 ? Math.min(16, MAX_FAN / (k - 1)) : 0
    return p.tools.map((tool, i) => {
      const angle = base + (i - (k - 1) / 2) * step
      const { x, y } = polar(KNOT_RADII[i % 2], angle)
      return { tool, label: toolLabel(tool), phase: p.name, x, y, angle }
    })
  })
}

const f = (n: number) => n.toFixed(1)

/** One silk ring: through each spoke at radius r, sagging toward the centre between spokes. */
export function ringPath(r: number, n: number): string {
  let d = ""
  for (let i = 0; i < n; i++) {
    const a = spokeAngle(i, n)
    const b = spokeAngle(i + 1, n)
    const from = polar(r, a)
    const sag = polar(r * 0.84, (a + b) / 2)
    const to = polar(r, b)
    d += i === 0 ? `M${f(from.x)} ${f(from.y)}` : ""
    d += ` Q${f(sag.x)} ${f(sag.y)} ${f(to.x)} ${f(to.y)}`
  }
  return `${d} Z`
}

/** Barry's thread between two knots: a slight curve toward the centre, like silk under its own weight. */
export function threadPath(a: Point, b: Point): string {
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  const ctrl = { x: mid.x + (C - mid.x) * 0.22, y: mid.y + (C - mid.y) * 0.22 }
  return `M${f(a.x)} ${f(a.y)} Q${f(ctrl.x)} ${f(ctrl.y)} ${f(b.x)} ${f(b.y)}`
}

/** Where a knot's label goes: just outside the knot, on the side away from the centre. */
export function labelAt(node: WebNode): { x: number; y: number; anchor: "start" | "end" | "middle" } {
  const out = polar(Math.hypot(node.x - C, node.y - C) + 25, node.angle)
  const cos = Math.cos((node.angle * Math.PI) / 180)
  const anchor = Math.abs(cos) < 0.25 ? "middle" : cos > 0 ? "start" : "end"
  return { x: out.x, y: out.y + 6, anchor }
}
