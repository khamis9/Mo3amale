import { Suspense } from "react";
import { connection } from "next/server";
import { listQueue, type CaseStatus } from "@/lib/supabase/queue";

const STATUS_STYLE: Record<CaseStatus, string> = {
  QUEUED: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200",
  REVIEWING: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200",
  NEEDS_CLARIFICATION: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
  READY_TO_DRAFT: "bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200",
  AWAITING_APPROVAL: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200",
  AWAITING_PAYMENT: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-200",
  ARCHIVING: "bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-200",
  COMPLETED: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  BLOCKED: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200",
};

export default function QueuePage() {
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10">
      <header className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-red-600">FAKE data only</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Morning queue</h1>
      </header>
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading queue…</p>}>
        <QueueTable />
      </Suspense>
    </main>
  );
}

async function QueueTable() {
  await connection();
  const result = await listQueue();

  if (!result.ok) {
    return (
      <p role="alert" className="rounded-md border border-red-300 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
        Could not load the queue: {result.error}
      </p>
    );
  }

  if (result.cases.length === 0) {
    return <p className="text-sm text-zinc-500">The queue is empty.</p>;
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
      <table className="w-full text-left text-sm">
        <thead className="bg-zinc-50 text-xs uppercase text-zinc-500 dark:bg-zinc-900">
          <tr>
            <th className="px-4 py-3 font-medium">Reference</th>
            <th className="px-4 py-3 font-medium">Client</th>
            <th className="px-4 py-3 font-medium">Mo3amle</th>
            <th className="px-4 py-3 font-medium">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {result.cases.map((c) => (
            <tr key={c.id}>
              <td className="px-4 py-3 font-mono">{c.reference}</td>
              <td className="px-4 py-3">{c.client_name}</td>
              <td className="px-4 py-3 text-zinc-500">{c.mo3amle_type ?? "Not chosen"}</td>
              <td className="px-4 py-3">
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[c.status]}`}>
                  {c.status}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
