import { cn } from "cn"
import { aiCostPerCase, humanCostPerFile, humanCounts, passRate, realVsFake } from "@/lib/queries/eval-derive.ts"
import type { EvalData } from "@/lib/queries/eval-types.ts"
import config from "@/config/eval-ui.json"
import { EvalChart } from "./eval-chart"

const usd = (n: number | null) => (n === null ? "unknown" : `$${n.toFixed(4)}`)

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-lg border border-line bg-surface p-5">
      <div className="text-[32px] leading-none font-bold tracking-[-0.02em] text-ink">{value}</div>
      <div className="mt-2 text-sm font-semibold text-ink">{label}</div>
      <div className="mt-1 text-sm text-ink-muted">{hint}</div>
    </div>
  )
}

/** The /eval page body: chart, human counts, cost, latest-run table, case labelling. */
export function EvalView({ data }: { data: EvalData }) {
  const latest = data.runs[data.runs.length - 1]
  if (!latest) return <p className="mt-6 text-ink-muted">No eval runs yet.</p>
  const rate = passRate(latest.cases)
  const human = humanCounts(latest)
  const { real, fake } = realVsFake(latest)
  const ai = aiCostPerCase(latest)
  const categories = [...new Set(latest.cases.map((c) => c.category))].join(", ")
  const scope = data.source === "fixture"
    ? `${real} real, ${fake} FAKE (synthetic) cases`
    : `Extraction only · ${real ? `${real} real, ` : ""}${fake} FAKE ${categories} cases · decisions not yet evaluated`
  const person = humanCostPerFile(config.humanMinutesPerFile, config.hourlyRateUsd)
  return (
    <div className="mt-8 flex flex-col gap-10">
      {data.source === "fixture" && (
        <div role="note" className="rounded-lg border border-line-strong bg-warn-tint px-4 py-3 text-sm text-warn">
          <strong>Sample data.</strong> No eval table exists yet, so these numbers are invented to show the layout. They are not results.
        </div>
      )}

      <section aria-labelledby="rate">
        <h2 id="rate" className="text-xl font-bold text-ink">Pass rate over time</h2>
        <p className="mt-4 text-[48px] leading-none font-bold tracking-[-0.02em] text-ink">
          {rate.passed}/{rate.total}
          <span className="ms-3 text-base font-normal tracking-normal text-ink-muted">cases passed in “{latest.label}”</span>
        </p>
        <div className="mt-6 rounded-lg border border-line bg-surface p-5"><EvalChart runs={data.runs} /></div>
      </section>

      <section aria-labelledby="human">
        <h2 id="human" className="text-xl font-bold text-ink">When a human was needed</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <Stat value={String(human.policyApprovals)} label="Policy approvals" hint="By design: irreversible steps wait for the paralegal." />
          <Stat value={String(human.legalEscalations)} label="Legal escalations" hint="Correct hand-offs to the lawyer." />
          <Stat value={String(human.agentCouldNot)} label="Agent could not" hint="Failures." />
        </div>
      </section>

      <section aria-labelledby="cost">
        <h2 id="cost" className="text-xl font-bold text-ink">Cost per case</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Stat value={usd(ai)} label="AI, measured" hint="Mean of run_calls cost per case in the latest run." />
          <Stat
            value={usd(person)}
            label="Human, per file"
            hint={person === null ? `Not set: ${config._status}. Edit config/eval-ui.json.` : `${config.humanMinutesPerFile} min at $${config.hourlyRateUsd}/h (${config._status}).`}
          />
        </div>
      </section>

      <section aria-labelledby="cases">
        <h2 id="cases" className="text-xl font-bold text-ink">Latest run: {latest.label}</h2>
        <p className="mt-2 text-sm text-ink-muted">
          {scope}. Model: {latest.model}.
        </p>
        <div className="mt-4 overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full min-w-[720px] text-start text-sm">
            <thead className="border-b border-line text-ink-muted">
              <tr>{["Case", "Category", "Result", "Needed human", "Cost", "Duration"].map((h) => <th key={h} scope="col" className="px-4 py-3 text-start font-semibold">{h}</th>)}</tr>
            </thead>
            <tbody>
              {latest.cases.map((c) => (
                <tr key={c.caseId} className="border-b border-line align-top last:border-0">
                  <td className="px-4 py-3 font-semibold text-ink">{c.caseId}{c.isFake && <span className="ms-2 text-xs font-normal text-ink-muted">FAKE</span>}</td>
                  <td className="px-4 py-3 text-ink-muted">{c.category}</td>
                  <td className="px-4 py-3">
                    <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", c.passed ? "bg-ok-tint text-ok" : "bg-danger-tint text-danger")}>{c.passed ? "Passed" : "Failed"}</span>
                    {!c.passed && (
                      <details className="mt-2">
                        <summary className="cursor-pointer text-ink-muted">Failure details</summary>
                        <ul className="mt-1 list-disc ps-5 text-ink">{c.failures.map((f) => <li key={f}>{f}</li>)}</ul>
                      </details>
                    )}
                  </td>
                  <td className="px-4 py-3 text-ink-muted">{c.human.replaceAll("_", " ")}</td>
                  <td className="px-4 py-3 text-ink-muted">{usd(c.costUsd)}</td>
                  <td className="px-4 py-3 text-ink-muted">{c.durationSec === null ? "unknown" : `${c.durationSec}s`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
