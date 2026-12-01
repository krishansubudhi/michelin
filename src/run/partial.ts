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

/**
 * Parse a journey file's text into steps, skipping blank, malformed and wrong-shaped lines. Pure.
 *
 * @param text e.g. '{"action":"run","input":"hi","got":"Hello","ms":900}\nnot json\n'.
 * @returns    The valid steps in order, e.g. [{action: "run", input: "hi", got: "Hello", ms: 900}].
 */
export function parseJourney(text: string): Step[] {
  return text.split("\n").flatMap((line) => {
    try {
      const s: unknown = JSON.parse(line);
      return validate(STEP, s) ? [] : [s as Step];
    } catch {
      return [];
    }
  });
}

/**
 * Read the steps an executor logged in its CUJ folder.
 *
 * @param out The CUJ's run folder, e.g. ".runs/<runid>/chat-name".
 * @returns   Its journey.jsonl steps; [] if the file is missing or unreadable.
 */
export function readJourney(out: string): Step[] {
  try {
    return parseJourney(readFileSync(join(out, JOURNEY), "utf8"));
  } catch {
    return [];
  }
}

/**
 * After a failed executor call, add the logged steps to executor.json as partial: {steps}. A valid or missing
 * executor.json is left alone.
 *
 * @param out The CUJ's run folder, e.g. ".runs/<runid>/chat-name".
 * @returns   How many partial steps were kept, e.g. 3; 0 if none.
 */
export function keepPartial(out: string): number {
  const f = join(out, "executor.json");
  if (!existsSync(f)) return 0;
  const e = JSON.parse(readFileSync(f, "utf8"));
  const steps = readJourney(out);
  if (e.ok || !steps.length) return 0;
  writeFileSync(f, JSON.stringify({ ...e, partial: { steps } }, null, 2));
  return steps.length;
}

/**
 * A failed executor's run.json status. Pure.
 *
 * @param error The call's error, e.g. "timeout after 20s".
 * @param n     Partial steps kept, e.g. 3.
 * @returns     e.g. "error: timeout after 20s (partial journey: 3 steps)", or "error: exit 1" when n is 0.
 */
export const failedStatus = (error: string, n: number) =>
  `error: ${error}${n ? ` (partial journey: ${n} step${n === 1 ? "" : "s"})` : ""}`;
