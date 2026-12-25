// Tests for partial.ts, no LLM: node --test test/partial.test.ts  (or npm test)
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { JOURNEY, failedStatus, keepPartial, parseJourney, readJourney } from "../src/run/partial.ts";

const step = { action: "run", input: "hi", got: "Hello", ms: 900 };
const tmp = () => mkdtempSync(join(tmpdir(), "partial-"));

test("parseJourney keeps valid step lines and counts malformed and wrong-shaped ones, not blank ones", () => {
  const text = [
    JSON.stringify(step),
    "",
    " ",
    "not json",
    '{"action":"run"}',
    "[1]",
    JSON.stringify({ ...step, ms: 5 }),
  ];
  assert.deepEqual(parseJourney(text.join("\n")), { steps: [step, { ...step, ms: 5 }], broken: 3 });
  assert.deepEqual(parseJourney(""), { steps: [], broken: 0 });
});

test("parseJourney: a last line cut off mid-write is not broken; the same line ended by a newline is", () => {
  const cut = `${JSON.stringify(step)}\n{"action":"r`;
  assert.deepEqual(parseJourney(cut), { steps: [step], broken: 0 });
  assert.deepEqual(parseJourney(`${cut}\n`), { steps: [step], broken: 1 });
});

test("readJourney: a missing file is no steps and none broken, never a throw", () => {
  assert.deepEqual(readJourney(tmp()), { steps: [], broken: 0 });
});

test("keepPartial adds a failed executor's logged steps to executor.json and counts broken lines; a valid result is left alone", () => {
  const out = tmp();
  writeFileSync(join(out, JOURNEY), `${JSON.stringify(step)}\nnot json\n{"half":`);
  writeFileSync(join(out, "executor.json"), JSON.stringify({ ok: false, error: "timeout after 20s" }));
  assert.deepEqual(keepPartial(out), [1, 1]);
  const e = JSON.parse(readFileSync(join(out, "executor.json"), "utf8"));
  assert.deepEqual(e, { ok: false, error: "timeout after 20s", partial: { steps: [step] } });
  writeFileSync(join(out, "executor.json"), JSON.stringify({ ok: true, data: {} }));
  assert.deepEqual(keepPartial(out), [0, 0]);
  assert.deepEqual(keepPartial(tmp()), [0, 0], "no executor.json");
});

test("failedStatus names the error, how far the partial journey got and any broken lines skipped", () => {
  assert.equal(failedStatus("timeout after 20s", 3), "error: timeout after 20s (partial journey: 3 steps)");
  assert.equal(failedStatus("timeout after 20s", 1), "error: timeout after 20s (partial journey: 1 step)");
  assert.equal(failedStatus("exit 1", 0), "error: exit 1");
  assert.equal(failedStatus("exit 1", 3, 1), "error: exit 1 (partial journey: 3 steps, 1 broken line skipped)");
  assert.equal(failedStatus("exit 1", 0, 2), "error: exit 1 (partial journey: 0 steps, 2 broken lines skipped)");
});
