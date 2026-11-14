import { seriesByCategory } from "@/lib/queries/eval-derive.ts"
import type { EvalRun } from "@/lib/queries/eval-types.ts"

// Hand-drawn SVG line chart: pass rate (0-100%) per run label, one line per category.
// Lines differ by colour AND dash so overlapping 100% lines stay readable.
const STYLES = [
  { color: "var(--ink)", dash: undefined },
  { color: "var(--lawyer)", dash: "7 4" },
  { color: "var(--warn)", dash: "2 4" },
  { color: "var(--ok)", dash: "12 4 2 4" },
  { color: "var(--ink-muted)", dash: "4 3" },
]

const W = 720, H = 300
const M = { top: 16, right: 24, bottom: 40, left: 48 }
const plotW = W - M.left - M.right
const plotH = H - M.top - M.bottom

export function EvalChart({ runs }: { runs: EvalRun[] }) {
  const series = seriesByCategory(runs)
  const x = (i: number) => M.left + (runs.length === 1 ? plotW / 2 : (i / (runs.length - 1)) * plotW)
  const y = (rate: number) => M.top + (1 - rate) * plotH
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Pass rate per category for each eval run" className="h-auto w-full">
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <line x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} stroke="var(--line)" />
            <text x={M.left - 8} y={y(t)} textAnchor="end" dominantBaseline="middle" fontSize="12" fill="var(--ink-muted)">{t * 100}%</text>
          </g>
        ))}
        {runs.map((r, i) => (
          <text key={r.label} x={x(i)} y={H - 14} textAnchor="middle" fontSize="12" fill="var(--ink-muted)">{r.label}</text>
        ))}
        {series.map((s, si) => {
          const st = STYLES[si % STYLES.length]
          const pts = s.points.map((p, i) => (p ? { x: x(i), y: y(p.passed / p.total) } : null))
          const path = pts.filter((p) => p !== null).map((p, i) => `${i ? "L" : "M"}${p.x},${p.y}`).join(" ")
          return (
            <g key={s.category}>
              <path d={path} fill="none" stroke={st.color} strokeWidth="2" strokeDasharray={st.dash} strokeLinejoin="round" />
              {pts.map((p, i) => p && <circle key={i} cx={p.x} cy={p.y} r="3.5" fill="var(--surface)" stroke={st.color} strokeWidth="2" />)}
            </g>
          )
        })}
      </svg>
      <figcaption className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink-muted">
        {series.map((s, si) => {
          const st = STYLES[si % STYLES.length]
          return (
            <span key={s.category} className="inline-flex items-center gap-2">
              <svg width="28" height="8" aria-hidden><line x1="0" x2="28" y1="4" y2="4" stroke={st.color} strokeWidth="2" strokeDasharray={st.dash} /></svg>
              {s.category}
            </span>
          )
        })}
      </figcaption>
      <table className="sr-only">
        <caption>Pass rate per category per run</caption>
        <thead><tr><th>Category</th>{runs.map((r) => <th key={r.label}>{r.label}</th>)}</tr></thead>
        <tbody>
          {series.map((s) => (
            <tr key={s.category}><th>{s.category}</th>{s.points.map((p, i) => <td key={i}>{p ? `${p.passed}/${p.total}` : "none"}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}
