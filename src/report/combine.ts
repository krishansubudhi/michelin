// Combine: `michelin combine <run-dir|parent-dir>...` writes one self-contained HTML page over many finished runs,
// one row per CUJ run with its result, agent, time and judges' reasons, linked to each run's own report.html.
//
//   node bin/michelin.js combine .runs/<runid> .runs/<runid> --out combined.html
//
// Test: npm test (combine.test.ts, no LLM).

import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { passed } from "../run/summary.ts";
import { esc, FOOTER_HTML, fmtMs, pill, TOPLINE_HTML } from "./html.ts";
import { loadRun } from "./report.ts";
import { TAILWIND_CSS } from "./tailwind.gen.ts";
import type { CujView, Loose } from "./view.ts";

/** One judge's vote on one expectation, e.g. {name: "claude-opus-5-5-high", pass: true, why: "says USA"}. */
type Judge = { name: string; pass: boolean | null; why: string };

/** One CUJ run on the combined page. */
export type Row = {
  /** CUJ id, or the folder's name when the run has none, e.g. "toy-country". */
  cuj: string;
  /** run.json subject, e.g. "subjects/toy"; "" if unknown. */
  subject: string;
  /** Agent under test, e.g. "opencode · ollama/x"; "" if unknown. */
  agent: string;
  /** pass, fail, infra (the run broke before judging) or none (nothing to judge). */
  state: "pass" | "fail" | "infra" | "none";
  /** Why it is infra or none, e.g. "boom" or "no run.json"; "" otherwise. */
  note: string;
  /** Each expectation with its majority and every judge's vote. */
  votes: { expectation: string; pass: boolean | null; judges: Judge[] }[];
  /** The agent's time in ms, e.g. 4200; null if unknown. */
  agentMs: number | null;
  /** run.json started, e.g. "2026-11-29T19:23:08.831Z"; "" if unknown. */
  started: string;
  /** Relative "/" path from the page to the run's report.html, e.g. "../.runs/x/report.html"; "" if absent. */
  link: string;
};

/**
 * Run folders under a path: itself if it holds run.json, else every descendant folder (depth <= 2) that does.
 *
 * @param dir   Folder, e.g. ".runs/2026-11-29T19-23-08-831Z".
 * @param depth Levels still to descend, e.g. 2.
 * @returns     Sorted run folders, e.g. [".runs/x/toy-country"]; [] if none or unreadable.
 */
function runsUnder(dir: string, depth: number): string[] {
  if (existsSync(join(dir, "run.json"))) return [dir];
  if (depth === 0) return [];
  let kids: string[];
  try {
    kids = readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
  } catch {
    return [];
  }
  return kids.flatMap((k) => runsUnder(join(dir, k), depth - 1));
}

/**
 * Expand the given paths into run folders; a path with no run anywhere is kept so it shows as "no result".
 *
 * @param paths Run or parent folders, e.g. [".runs/2026-11-29T19-23-08-831Z", "empty/"].
 * @returns     Run folders in order, e.g. [".runs/2026-11-29T19-23-08-831Z/toy-country", "empty/"].
 */
export const findRuns = (paths: string[]): string[] =>
  paths.flatMap((p) => {
    const found = runsUnder(p, 2);
    return found.length ? found : [p];
  });

/**
 * Why a CUJ never reached a fair judgement, or "" if it did. Pure.
 *
 * @param run run.json contents, e.g. {setup: "failed", setupError: "boom"}.
 * @param c   The CUJ's view.
 * @returns   e.g. "boom", "error: timeout after 600s", "empty agent reply"; "" when the run was sound.
 */
function infraNote(run: Loose, c: CujView): string {
  if (run.setup !== undefined && run.setup !== "ok") return String(run.setupError || `setup ${run.setup}`);
  if (/^(error|skipped)/.test(c.status)) return c.status;
  return executorNote(c);
}

/**
 * Why the executor's result is unusable, or "". Pure.
 *
 * @param c The CUJ's view, e.g. with executor {ok: true, data: {reply: ""}}.
 * @returns e.g. the executor's error, "empty agent reply", or "" when absent or sound.
 */
function executorNote(c: CujView): string {
  const e = c.executor;
  if (!e) return "";
  if (!e.ok) return e.error;
  return String(e.data?.reply ?? "").trim() ? "" : "empty agent reply";
}

/**
 * A value as a finite number. Pure.
 *
 * @param x e.g. "1200" or 2500.
 * @returns e.g. 1200; null for undefined, "" or other non-numbers.
 */
const num = (x: unknown): number | null =>
  x === undefined || x === "" || !Number.isFinite(Number(x)) ? null : Number(x);

/**
 * The agent's time: its agent_ms metric, else the executor session's ms. Pure.
 *
 * @param c The CUJ's view.
 * @returns e.g. 4200; null if neither is a number.
 */
function agentTime(c: CujView): number | null {
  const metrics: Loose[] = c.executor?.ok ? [c.executor.data?.metrics].flat() : [];
  const m = num(metrics.find((x) => x?.name === "agent_ms")?.value);
  return m ?? num(c.sessions.find(([label]) => label === "executor")?.[1]?.ms);
}

/**
 * Each expectation with its majority and every judge's vote. Pure.
 *
 * @param c The CUJ's view.
 * @returns e.g. [{expectation: "says USA", pass: true, judges: [{name: "J1", pass: true, why: "it does"}]}].
 */
const votesOf = (c: CujView): Row["votes"] =>
  c.outcomes.map((o) => ({
    expectation: String(o.expectation ?? ""),
    pass: o.pass ?? null,
    judges: Object.entries(o.votes ?? {}).map(([name, v]) => ({ name, pass: v?.pass ?? null, why: v?.why ?? "" })),
  }));

/**
 * A run's fields shared by all its rows. Pure.
 *
 * @param run run.json contents, e.g. {subject: "subjects/toy", agent: {AGENT: "opencode", AGENT_MODEL: "ollama/x"}}.
 * @returns   {subject, agent: e.g. "opencode · ollama/x", started}; "" for each unknown.
 */
const runInfo = (run: Loose) => ({
  subject: String(run.subject ?? ""),
  agent: [run.agent?.AGENT, run.agent?.AGENT_MODEL].filter(Boolean).join(" · "),
  started: String(run.started ?? ""),
});

/**
 * One CUJ's row. Pure.
 *
 * @param run  run.json contents, e.g. {subject: "subjects/toy", agent: {AGENT: "opencode"}, started: "..."}.
 * @param c    The CUJ's view.
 * @param link The run's report link, e.g. "r1/report.html", or "".
 * @returns    The Row.
 */
function cujRow(run: Loose, c: CujView, link: string): Row {
  const note = infraNote(run, c);
  const none = !c.outcomes.length && !c.score;
  const state = note ? "infra" : none ? "none" : passed(c.score) ? "pass" : "fail";
  const shown = note || (none ? "no verdict" : "");
  return { ...runInfo(run), link, cuj: c.id, state, note: shown, votes: votesOf(c), agentMs: agentTime(c) };
}

/**
 * Load each run folder into rows, one per CUJ, sorted by CUJ then start time.
 *
 * @param dirs    Run folders, e.g. from findRuns.
 * @param outFile Where the page will be written, e.g. "out/combined.html"; links are relative to its folder.
 * @returns       The rows; a folder without run.json or CUJs gives one "none" row named after it.
 */
export function combineRows(dirs: string[], outFile: string): Row[] {
  const from = dirname(resolve(outFile));
  const rows = dirs.flatMap((dir) => {
    const report = resolve(dir, "report.html");
    const link = existsSync(report) ? relative(from, report).split(sep).join("/") : "";
    const view = loadRun(dir);
    if (existsSync(join(dir, "run.json")) && view.cujs.length) return view.cujs.map((c) => cujRow(view.run, c, link));
    const note = existsSync(join(dir, "run.json")) ? "no CUJs in run" : "no run.json";
    const empty = { cuj: basename(resolve(dir)), state: "none" as const, note, votes: [], agentMs: null, link };
    return [{ ...empty, ...runInfo(view.run) }];
  });
  return rows.sort((a, b) => a.cuj.localeCompare(b.cuj) || a.started.localeCompare(b.started));
}

/** Each state's pill. */
const PILL = {
  pass: pill("PASS", "ok"),
  fail: pill("FAIL", "bad"),
  infra: pill("INFRA ERROR", "na"),
  none: pill("NO RESULT", "na"),
};

/**
 * The totals line. Pure.
 *
 * @param rows The rows.
 * @returns    e.g. "1/4 passed · 1 infra error · 1 no result"; zero parts after the first are left out.
 */
export function totalLine(rows: Row[]): string {
  const n = (s: Row["state"]) => rows.filter((r) => r.state === s).length;
  const infra = n("infra") ? ` · ${n("infra")} infra error` : "";
  return `${n("pass")}/${rows.length} passed${infra}${n("none") ? ` · ${n("none")} no result` : ""}`;
}

/**
 * A row's judges (or its infra/no-result note) as a folded block. Pure.
 *
 * @param r The row.
 * @returns HTML <details>.
 */
function judgesHtml(r: Row): string {
  const vote = (p: boolean | null) =>
    p === null ? pill("NO VOTE", "na") : pill(p ? "PASS" : "FAIL", p ? "ok" : "bad");
  const items = r.votes.map(
    (v) =>
      `<li>${vote(v.pass)} ${esc(v.expectation)}<ul>` +
      v.judges.map((j) => `<li>${esc(j.name)}: ${vote(j.pass)} ${esc(j.why)}</li>`).join("") +
      `</ul></li>`,
  );
  const note = r.note ? `<p class="muted">${esc(r.note)}</p>` : "";
  return `<details><summary>judges</summary>${note}<ul>${items.join("")}</ul></details>`;
}

/**
 * The whole combined page. Pure.
 *
 * @param rows  The rows, e.g. from combineRows.
 * @param title The page title, e.g. "Combined report".
 * @param now   When it was made, shown in the header.
 * @returns     The full HTML document.
 */
export function combineHtml(rows: Row[], title: string, now: Date): string {
  const head = ["CUJ", "subject", "agent", "result", "agent time", "started", "judges"];
  const tr = rows.map(
    (r) =>
      `<tr><th scope="row">${r.link ? `<a href="${esc(r.link)}">${esc(r.cuj)}</a>` : esc(r.cuj)}</th>` +
      `<td>${esc(r.subject)}</td><td>${esc(r.agent)}</td><td>${PILL[r.state]}</td>` +
      `<td>${r.agentMs === null ? "—" : esc(fmtMs(r.agentMs))}</td><td>${esc(r.started)}</td><td>${judgesHtml(r)}</td></tr>`,
  );
  return (
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>${esc(title)}</title><style>${TAILWIND_CSS}</style></head><body>${TOPLINE_HTML}` +
    `<header class="bar"><div class="bar-in"><h1>${esc(title)}</h1>` +
    `<p class="muted">${esc(totalLine(rows))} · generated ${esc(now.toISOString())}</p></div></header>` +
    `<main class="page"><section class="card"><div class="scroll"><table><thead><tr>` +
    `${head.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody>${tr.join("")}</tbody></table></div>` +
    `</section></main>${FOOTER_HTML}</body></html>`
  );
}

/**
 * The combine command: find the runs, build the page, write it, print its path and the totals.
 *
 * @param args runs: run or parent folders, e.g. [".runs/x"]; out: the page, default "combined-report.html";
 *             title: default "Combined report".
 */
export function combineMain(args: { runs: string[]; out?: string; title?: string }): void {
  const out = resolve(args.out ?? "combined-report.html");
  const rows = combineRows(findRuns(args.runs), out);
  writeFileSync(out, combineHtml(rows, args.title ?? "Combined report", new Date()));
  console.log(out);
  console.log(totalLine(rows));
}
