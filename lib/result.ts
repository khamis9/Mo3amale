// Shared result type. Expected failures return fail(...); only bugs throw.
// Used by every layer: config, llm, agent, supabase.

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

/** Wraps a successful value. */
export function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

/** An expected failure with a human-readable message. */
export function fail(error: string): Result<never> {
  return { ok: false, error };
}
