// A finished run's outcome for the terminal: the per-CUJ summary with its total, and the exit code.
//
// Test: node --test test/summary.test.ts

/**
 * Whether a score means every expectation passed. Pure.
 *
 * @param score A run.json score, e.g. "passed 2/2" (true) or "passed 1/2" (false); undefined or "" is false.
 * @returns     True only for "passed n/n".
 */
export const passed = (score?: string) => /^passed (\d+)\/\1$/.test(score ?? "");

/**
 * The end-of-run summary over one or more runs: one line per CUJ, then the total. Pure.
 * A CUJ that ran more than once (--runs n) keeps every run: its line names each run's score and status, and it
 * passes only when every run did.
 *
 * @param runs Each run's run.json contents (defs, cujs, scores), in order.
 * @returns   e.g. "PASS  toy-country   passed 2/2  (done)\n...\ntotal: 1/2 CUJs passed"; with --runs 2 a line reads
 *            "FAIL  toy-country  1/2 runs passed: passed 2/2 (done), passed 1/2 (done)" and the total adds
 *            "(3/4 runs)". A run passes only when every expectation did ("passed n/n"). A CUJ whose every failing run has
 *            an "error: ..." status (e.g. the executor timed out) reads INFRA, not FAIL, and the total adds "· 1 infra error".
 */
export function summary(
  runs: { defs: object; cujs: Record<string, string>; scores: Record<string, string> }[],
): string {
  const seen = new Map<string, { score: string; status: string }[]>();
  for (const r of runs)
    for (const id of Object.keys(r.defs))
      seen.set(id, [...(seen.get(id) ?? []), { score: r.scores[id] ?? "unjudged", status: r.cujs[id] ?? "not run" }]);
  const ids = [...seen.keys()];
  const ok = (x: { score: string }) => passed(x.score);
  const pass = (id: string) => seen.get(id)!.every(ok);
  // INFRA, not FAIL: a run that failed only because the harness broke (e.g. the executor timed out).
  const infra = (id: string) => !pass(id) && seen.get(id)!.every((x) => ok(x) || x.status.startsWith("error"));
  const w = Math.max(0, ...ids.map((id) => id.length));
  const line = (id: string) => {
    const all = seen.get(id)!;
    const what =
      all.length === 1
        ? `${all[0].score}  (${all[0].status})`
        : `${all.filter(ok).length}/${all.length} runs passed: ${all.map((x) => `${x.score} (${x.status})`).join(", ")}`;
    return `${pass(id) ? "PASS" : infra(id) ? "INFRA" : "FAIL"}  ${id.padEnd(w)}  ${what}`;
  };
  const each = [...seen.values()].flat();
  const repeated = each.length > ids.length ? ` (${each.filter(ok).length}/${each.length} runs)` : "";
  const errs = ids.filter(infra).length ? ` · ${ids.filter(infra).length} infra error` : "";
  return [...ids.map(line), `total: ${ids.filter(pass).length}/${ids.length} CUJs passed${repeated}${errs}`].join("\n");
}

/**
 * A run's own check result on a CUJ, from its score. Pure.
 *
 * @param score The run.json score, e.g. "passed 3/3"; undefined when the run has none.
 * @returns     "CHECK PASS (passed 3/3)" when every expectation passed, "CHECK FAIL (passed 2/4)" otherwise,
 *              "CHECK FAIL (unjudged)" when there is no score.
 */
export const checkLine = (score?: string) => `CHECK ${passed(score) ? "PASS" : "FAIL"} (${score ?? "unjudged"})`;

/** The exit code under --fail-on-fail when a CUJ did not pass; 1 is an error and 2 a usage error (runMain). */
export const NOT_PASSED = 3;

/**
 * The process exit code for a command's finished runs. Pure.
 *
 * @param runs       Each run's run.json contents, in order.
 * @param failOnFail True with --fail-on-fail; without it failing CUJs are results, not errors.
 * @returns          1 if any setup failed (nothing was tested); NOT_PASSED if failOnFail and any run of any CUJ did not
 *                   pass every expectation or was not judged (the summary's total is short of n/n); else 0.
 */
export function exitCode(
  runs: { setup: string; defs: object; scores: Record<string, string> }[],
  failOnFail = false,
): number {
  if (runs.some((r) => r.setup !== "ok")) return 1;
  const allPassed = runs.every((r) => Object.keys(r.defs).every((id) => passed(r.scores[id])));
  return failOnFail && !allPassed ? NOT_PASSED : 0;
}

/**
 * Whether a CUJ's executor was called, so there is something to judge. Pure.
 *
 * @param status The CUJ's status in run.json, e.g. "done", "error: timed out", "unsupported: ...".
 * @returns      True for "done" and "error: ..."; false for a CUJ that was skipped or unsupported, or has no status.
 */
export const didRun = (status: string | undefined) => /^(done|error)/.test(status ?? "");
