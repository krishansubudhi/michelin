// Partial journey: the executor appends each step to <cuj-id>/journey.jsonl as it goes, so a run killed at timeout_s
// (or ending with no valid result) still leaves the steps it took. keepPartial copies them into executor.json.
//
// Test: node --test test/partial.test.ts (no LLM).

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { EXECUTOR, validate, type Schema, type Step } from "../llm/schemas.ts";

/** The file the executor appends its steps to, one JSON line each, inside its CUJ folder. */
export const JOURNEY = "journey.jsonl";

/** The schema of one step, taken from EXECUTOR's steps. */
const STEP = ((EXECUTOR as { properties: Record<string, Schema> }).properties.steps as { items: Schema }).items;

/** A journey file, parsed: its valid steps in order, and how many broken lines were skipped. */
export type Journey = { steps: Step[]; broken: number };

/**
 * Parse a journey file's text into steps, skipping and counting malformed and wrong-shaped lines. Pure.
 * Blank lines are not counted, nor is a last line with no newline that isn't JSON: the executor was killed mid-write.
 *
 * @param text e.g. '{"action":"run","input":"hi","got":"Hello","ms":900}\nnot json\n{"action":"r'.
 * @returns    e.g. {steps: [{action: "run", input: "hi", got: "Hello", ms: 900}], broken: 1}.
 */
export function parseJourney(text: string): Journey {
  const steps: Step[] = [];
  let broken = 0;
  const lines = text.split("\n");
  for (const [i, line] of lines.entries()) {
    if (!line.trim()) continue;
    try {
      const s: unknown = JSON.parse(line);
      if (validate(STEP, s)) broken++;
      else steps.push(s as Step);
    } catch {
      if (i < lines.length - 1) broken++;
    }
  }
  return { steps, broken };
}

/**
 * Read the steps an executor logged in its CUJ folder.
 *
 * @param out The CUJ's run folder, e.g. ".runs/<runid>/chat-name".
 * @returns   Its parsed journey.jsonl; no steps and none broken if the file is missing or unreadable.
 */
export function readJourney(out: string): Journey {
  try {
    return parseJourney(readFileSync(join(out, JOURNEY), "utf8"));
  } catch {
    return { steps: [], broken: 0 };
  }
}

/**
 * After a failed executor call, add the logged steps to executor.json as partial: {steps}. A valid or missing
 * executor.json is left alone.
 *
 * @param out The CUJ's run folder, e.g. ".runs/<runid>/chat-name".
 * @returns   [partial steps kept, broken lines skipped], e.g. [3, 1]; [0, 0] if none.
 */
export function keepPartial(out: string): [kept: number, broken: number] {
  const f = join(out, "executor.json");
  if (!existsSync(f)) return [0, 0];
  const e = JSON.parse(readFileSync(f, "utf8"));
  if (e.ok) return [0, 0];
  const { steps, broken } = readJourney(out);
  if (steps.length) writeFileSync(f, JSON.stringify({ ...e, partial: { steps } }, null, 2));
  return [steps.length, broken];
}

/**
 * A failed executor's run.json status. Pure.
 *
 * @param error  The call's error, e.g. "timeout after 20s".
 * @param n      Partial steps kept, e.g. 3.
 * @param broken Broken journey lines skipped, e.g. 1.
 * @returns      e.g. "error: timeout after 20s (partial journey: 3 steps, 1 broken line skipped)"; "error: exit 1" when
 *               n and broken are 0.
 */
export function failedStatus(error: string, n: number, broken = 0): string {
  const count = (k: number, noun: string) => `${k} ${noun}${k === 1 ? "" : "s"}`;
  const skipped = broken ? `, ${count(broken, "broken line")} skipped` : "";
  return `error: ${error}${n || broken ? ` (partial journey: ${count(n, "step")}${skipped})` : ""}`;
}
