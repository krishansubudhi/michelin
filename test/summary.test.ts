// Tests for summary.ts, no LLM: node --test test/summary.test.ts  (or npm test)
import { test } from "node:test";
import assert from "node:assert/strict";
import { SKIPPED } from "../src/run/runner.ts";
import { NOT_PASSED, exitCode, summary } from "../src/run/summary.ts";

test("summary: a line per CUJ across runs, PASS only when every expectation passed, then the total", () => {
  const defs = {
    a: { path: "a.yaml", instruction: "", timeout_s: 1 },
    bb: { path: "bb.yaml", instruction: "", timeout_s: 1 },
  };
  const [one, two] = [
    {
      defs: { a: defs.a, bb: defs.bb },
      cujs: { a: "done", bb: "done" },
      scores: { a: "passed 2/2", bb: "passed 1/2" },
    },
    { defs: { c: defs.a }, cujs: { c: SKIPPED }, scores: {} },
  ];
  const s = summary([one, two]);
  assert.equal(
    s,
    [
      "PASS  a   passed 2/2  (done)",
      "FAIL  bb  passed 1/2  (done)",
      `FAIL  c   unjudged  (${SKIPPED})`,
      "total: 1/3 CUJs passed",
    ].join("\n"),
  );
});

test("summary: --runs n keeps every run of a CUJ, which passes only when every run did", () => {
  const def = { path: "a.yaml", instruction: "", timeout_s: 1 };
  const run = (a: string, b: string) => ({
    defs: { a: def, b: def },
    cujs: { a: "done", b: "done" },
    scores: { a, b },
  });
  const s = summary([
    run("passed 2/2", "passed 1/1"),
    run("passed 1/2", "passed 1/1"),
    run("passed 2/2", "passed 1/1"),
  ]);
  assert.equal(
    s,
    [
      "FAIL  a  2/3 runs passed: passed 2/2 (done), passed 1/2 (done), passed 2/2 (done)",
      "PASS  b  3/3 runs passed: passed 1/1 (done), passed 1/1 (done), passed 1/1 (done)",
      "total: 1/2 CUJs passed (5/6 runs)",
    ].join("\n"),
  );
});

test("summary: a CUJ that failed only on an executor error (e.g. timeout) reads INFRA, not FAIL, and is totalled", () => {
  const def = { path: "a.yaml", instruction: "", timeout_s: 1 };
  const run = {
    defs: { a: def, b: def },
    cujs: { a: "error: timeout after 20s (partial journey: 2 steps)", b: "done" },
    scores: { a: "incomplete: passed 0/1", b: "passed 1/1" },
  };
  assert.equal(
    summary([run]),
    [
      "INFRA  a  incomplete: passed 0/1  (error: timeout after 20s (partial journey: 2 steps))",
      "PASS  b  passed 1/1  (done)",
      "total: 1/2 CUJs passed · 1 infra error",
    ].join("\n"),
  );
});

test("exitCode: a CUJ that failed or was not judged is 0, or NOT_PASSED (3) with --fail-on-fail; a failed setup is 1", () => {
  const run = (score?: string, setup = "ok") => {
    const scores: Record<string, string> = score ? { a: score } : {};
    return { setup, defs: { a: {} }, scores };
  };
  const [good, bad] = [run("passed 2/2"), run("passed 1/2")];
  assert.equal(NOT_PASSED, 3);
  assert.equal(exitCode([good, good], true), 0);
  for (const runs of [[bad], [run()], [run("unjudged")], [run("incomplete: passed 1/1")], [good, bad, good]]) {
    assert.equal(exitCode(runs), 0);
    assert.equal(exitCode(runs, true), 3);
  }
  assert.equal(exitCode([bad, run(undefined, "failed")], true), 1);
  assert.equal(exitCode([good, run(undefined, "failed")]), 1);
});
