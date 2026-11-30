// Tests for combine.ts: builds run folders in temp dirs, combines them, and reads the written page.
//
// Run: npm test (or node --test test/combine.test.ts). No LLM.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { combineHtml, combineMain, combineRows, findRuns } from "../src/report/combine.ts";

/**
 * Write files under a folder.
 *
 * @param dir   The folder, e.g. "/tmp/x/run1".
 * @param files Relative path to content; objects are written as JSON, e.g. {"run.json": {...}}.
 * @returns     dir.
 */
function put(dir: string, files: Record<string, unknown>): string {
  for (const [p, v] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), typeof v === "string" ? v : JSON.stringify(v));
  }
  return dir;
}

/**
 * The files of a judged one-CUJ run.
 *
 * @param cuj     CUJ id, e.g. "toy-country".
 * @param started Start time, e.g. "2026-11-29T19:00:00.000Z".
 * @param votes   One entry per expectation: judge name to [pass, why], e.g. [{J1: [true, "ok"]}].
 * @returns       Files for put().
 */
function judgedRun(cuj: string, started: string, votes: Record<string, [boolean, string]>[]) {
  const outcomes = votes.map((v, i) => {
    const vs = Object.fromEntries(Object.entries(v).map(([n, [pass, why]]) => [n, { pass, why }]));
    return { expectation: `expect ${i}`, votes: vs, pass: Object.values(v).every(([p]) => p) };
  });
  const ok = outcomes.filter((o) => o.pass).length;
  return {
    "run.json": {
      subject: "subjects/toy",
      agent: { AGENT: "opencode", AGENT_MODEL: "ollama/x" },
      started,
      setup: "ok",
      cujs: { [cuj]: "done" },
      scores: { [cuj]: `passed ${ok}/${outcomes.length}` },
      sessions: { [`${cuj}/executor`]: { ms: 2500 } },
    },
    [`${cuj}/executor.json`]: { ok: true, data: { steps: [], reply: "done it", metrics: [] } },
    [`${cuj}/verdict.json`]: outcomes,
    "report.html": "<p>report</p>",
  };
}

/** Build every fixture folder under one temp root; returns the root and each folder. */
function fixtures() {
  const root = mkdtempSync(join(tmpdir(), "combine-"));
  const pass = put(
    join(root, "pass"),
    judgedRun("a-pass", "2026-11-29T19:00:00.000Z", [{ J1: [true, "fine"] }, { J1: [true, "fine"] }]),
  );
  const fail = put(
    join(root, "fail"),
    judgedRun("b-fail<b>", "2026-11-29T19:01:00.000Z", [
      { J1: [true, "saw USA"], J2: [true, "said USA"] },
      { J1: [false, "no <b>flag</b> shown"], J2: [false, "missing the flag"] },
    ]),
  );
  const infra = put(join(root, "infra"), {
    "run.json": {
      subject: "subjects/toy",
      setup: "failed",
      setupError: "boom",
      cujs: { "c-infra": "skipped (setup failed)" },
    },
  });
  const empty = put(join(root, "emptyreply"), {
    "run.json": { subject: "subjects/toy", setup: "ok", cujs: { "d-empty": "done" }, scores: {} },
    "d-empty/executor.json": {
      ok: true,
      data: { steps: [], reply: "  ", metrics: [{ name: "agent_ms", value: "1200" }] },
    },
  });
  const none = join(root, "e-none");
  mkdirSync(none);
  const parent = join(root, "parent");
  put(join(parent, "a-pass"), judgedRun("a-pass", "2026-11-29T18:00:00.000Z", [{ J1: [true, "early"] }]));
  put(join(parent, "f-nested"), judgedRun("f-nested", "2026-11-29T18:00:01.000Z", [{ J1: [true, "ok"] }]));
  return { root, pass, fail, infra, empty, none, parent };
}

test("findRuns: a run is kept, a parent expands to its nested runs (sorted), an empty folder stays", () => {
  const f = fixtures();
  assert.deepEqual(findRuns([f.pass, f.parent, f.none]), [
    f.pass,
    join(f.parent, "a-pass"),
    join(f.parent, "f-nested"),
    f.none,
  ]);
});

test("combineRows: states, notes, agent, time, link, and sort by CUJ then start", () => {
  const f = fixtures();
  const out = join(f.root, "out.html");
  const rows = combineRows(findRuns([f.fail, f.infra, f.empty, f.none, f.pass, f.parent]), out);
  assert.deepEqual(
    rows.map((r) => [r.cuj, r.state, r.note]),
    [
      ["a-pass", "pass", ""],
      ["a-pass", "pass", ""],
      ["b-fail<b>", "fail", ""],
      ["c-infra", "infra", "boom"],
      ["d-empty", "infra", "empty agent reply"],
      ["e-none", "none", "no run.json"],
      ["f-nested", "pass", ""],
    ],
  );
  assert.equal(rows[0].started, "2026-11-29T18:00:00.000Z");
  assert.equal(rows[1].link, "pass/report.html");
  assert.equal(rows[1].agent, "opencode · ollama/x");
  assert.equal(rows[1].agentMs, 2500);
  assert.equal(rows[4].agentMs, 1200);
  assert.equal(rows[3].link, "");
  assert.deepEqual(rows[2].votes[1].judges, [
    { name: "J1", pass: false, why: "no <b>flag</b> shown" },
    { name: "J2", pass: false, why: "missing the flag" },
  ]);
});

test("combineHtml: totals leave out zero parts", () => {
  const row = {
    cuj: "x",
    subject: "",
    agent: "",
    state: "pass" as const,
    note: "",
    votes: [],
    agentMs: null,
    started: "",
    link: "",
  };
  const html = combineHtml([row], "T", new Date("2026-11-30T00:00:00.000Z"));
  assert.match(html, /1\/1 passed · generated 2026-11-30T00:00:00\.000Z/);
  assert.doesNotMatch(html, /infra error|no result/);
});

test("combineMain: writes --out with totals, judges' reasons, working relative links and escaped text", () => {
  const f = fixtures();
  const outDir = mkdtempSync(join(tmpdir(), "combine-out-"));
  const out = join(outDir, "c.html");
  combineMain({ runs: [f.pass, f.fail, f.infra, f.empty, f.none], out, title: "My <runs>" });
  const html = readFileSync(out, "utf8");
  assert.match(html, /<h1>My &lt;runs&gt;<\/h1>/);
  assert.match(html, /1\/5 passed · 2 infra error · 1 no result/);
  assert.match(html, /saw USA[\s\S]*missing the flag/);
  assert.match(html, /no &lt;b&gt;flag&lt;\/b&gt; shown/);
  assert.match(html, />b-fail&lt;b&gt;<\/a>/);
  assert.doesNotMatch(html, /b-fail<b>|<b>flag/);
  assert.match(html, /INFRA ERROR[\s\S]*boom/);
  const hrefs = [...html.matchAll(/href="([^"]*\/report\.html)"/g)].map((m) => m[1]);
  assert.equal(hrefs.length, 2);
  for (const h of hrefs) assert.ok(existsSync(resolve(dirname(out), h)), h);
  assert.equal(basename(dirname(resolve(dirname(out), hrefs[0]))), "pass");
});
