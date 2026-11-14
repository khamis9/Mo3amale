"use client"

import { useRef, useState } from "react"
import { Check, FlaskConical, Play, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { getBrowserSupabase } from "@/app/_lib/supabase-browser"
import { approveApproval, executeApproval, rejectApproval } from "@/lib/queries/approvals.ts"
import { approvalStateOf, rawPayload, type ApprovalRow } from "@/lib/queries/approval-view.ts"
import type { Result } from "@/lib/result"
import type { ApprovalDisplayState } from "./approval-state-badge"

type What = "approve" | "reject" | "execute" | "demo"

/** What the last request returned. Only database responses are stored here, never a guess. */
export type Outcome =
  | { kind: "idle" }
  | { kind: "busy"; what: What }
  | { kind: "error"; what: What; message: string; code?: string }
  | { kind: "returned"; what: "execute" | "demo"; result: unknown }

/** Screen state: the stored state, overridden only while a run is in flight or right after it failed. */
export function displayStateOf(row: ApprovalRow, outcome: Outcome): ApprovalDisplayState {
  if (outcome.kind === "busy" && outcome.what === "execute") return "executing"
  if (outcome.kind === "error" && outcome.what === "execute") return "failed"
  return approvalStateOf(row)
}

const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === "1"

/**
 * Approve / Reject / Run for one approval. Each click sends exactly one request and
 * shows what the database returned. `onChanged` re-reads the row from the database.
 */
export function ApprovalActions({
  row,
  outcome,
  setOutcome,
  onChanged,
}: {
  row: ApprovalRow
  outcome: Outcome
  setOutcome: (o: Outcome) => void
  onChanged: () => void
}) {
  const [note, setNote] = useState("")
  const inFlight = useRef(false)
  const state = approvalStateOf(row)
  const busy = outcome.kind === "busy"

  async function send(what: What, request: () => Promise<Result<unknown>>) {
    // One request per click: ignore clicks while a request is in flight.
    if (inFlight.current) return
    inFlight.current = true
    setOutcome({ kind: "busy", what })
    try {
      const res = await request()
      if (!res.ok) setOutcome({ kind: "error", what, message: res.error, code: res.code })
      else if (what === "execute" || what === "demo") setOutcome({ kind: "returned", what, result: res.value })
      else setOutcome({ kind: "idle" })
    } catch (err) {
      // Network failure: the request may not have reached the database.
      setOutcome({ kind: "error", what, message: err instanceof Error ? err.message : String(err) })
    } finally {
      inFlight.current = false
      onChanged()
    }
  }

  function client() {
    const supabase = getBrowserSupabase()
    if (!supabase) throw new Error("Supabase is not configured for this environment.")
    return supabase
  }

  return (
    <div className="flex flex-col gap-6">
      {state === "pending" && (
        <section aria-labelledby="decide-title" className="rounded-lg border border-line bg-surface p-5">
          <h2 id="decide-title" className="text-base font-semibold text-ink">
            Your decision
          </h2>
          <p className="mt-1 text-sm text-ink-muted">Approving does not run anything yet. You run it in a separate step.</p>
          <div className="mt-4 flex flex-col gap-2">
            <Label htmlFor="decision-note">Note (optional)</Label>
            <Input id="decision-note" value={note} onChange={(e) => setNote(e.target.value)} disabled={busy} maxLength={500} />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => void send("approve", () => approveApproval(client(), row.id, note))}>
              <Check aria-hidden />
              {busy && outcome.what === "approve" ? "Approving…" : "Approve"}
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => void send("reject", () => rejectApproval(client(), row.id, note))}>
              <X aria-hidden />
              {busy && outcome.what === "reject" ? "Rejecting…" : "Reject"}
            </Button>
          </div>
        </section>
      )}

      {state === "approved" && (
        <section aria-labelledby="run-title" className="rounded-lg border border-line bg-surface p-5">
          <h2 id="run-title" className="text-base font-semibold text-ink">
            Run the approved action
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            Calls execute_approved_action once. It cannot be undone, and the approval cannot be used again.
          </p>
          <Button className="mt-4" disabled={busy} onClick={() => void send("execute", () => executeApproval(client(), row.id))}>
            <Play aria-hidden />
            {busy && outcome.what === "execute" ? "Executing…" : "Run approved action"}
          </Button>
        </section>
      )}

      <OutcomeNote outcome={outcome} />

      {DEMO_MODE && (state === "pending" || state === "rejected") && (
        <section aria-labelledby="demo-title" className="rounded-lg border border-dashed border-line-strong bg-paper p-5">
          <h2 id="demo-title" className="flex items-center gap-2 text-base font-semibold text-ink">
            <FlaskConical aria-hidden className="size-4" />
            Demo: the lock
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            Calls execute_approved_action on this {state} approval. Whatever the database answers is shown as is.
          </p>
          <Button variant="outline" className="mt-4" disabled={busy} onClick={() => void send("demo", () => executeApproval(client(), row.id))}>
            {busy && outcome.what === "demo" ? "Calling the database…" : "Try to run without approval"}
          </Button>
        </section>
      )}
    </div>
  )
}

const VERB: Record<What, string> = {
  approve: "Approve",
  reject: "Reject",
  execute: "Run",
  demo: "Run without approval",
}

function OutcomeNote({ outcome }: { outcome: Outcome }) {
  if (outcome.kind === "error") {
    const refusal = outcome.what === "demo"
    return (
      <div role="alert" className="rounded-lg border border-danger/30 bg-danger-tint p-4">
        <p className="text-sm font-semibold text-danger">
          {refusal ? "The database refused." : `${VERB[outcome.what]} failed. The database returned:`}
        </p>
        <pre className="mt-2 font-mono text-[13px] break-words whitespace-pre-wrap text-ink">
          {outcome.message}
          {outcome.code ? `\n(code ${outcome.code})` : ""}
        </pre>
      </div>
    )
  }
  if (outcome.kind === "returned") {
    return (
      <div role="status" className="rounded-lg border border-line bg-surface p-4">
        <p className="text-sm font-semibold text-ink">
          {outcome.what === "demo" ? "The database accepted the call and returned:" : "Executed. execute_approved_action returned:"}
        </p>
        <pre className="mt-2 max-h-80 overflow-auto font-mono text-[13px] whitespace-pre-wrap text-ink" dir="ltr">
          {rawPayload(outcome.result)}
        </pre>
      </div>
    )
  }
  return null
}
