// The browser tool check: michelin ships playwright-cli as a dependency, puts it on the executor's PATH, and fails
// before the run when a subject drives a browser but playwright-cli or Google Chrome is missing.
//
// Test: npm test (browser.test.ts, no LLM).
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { delimiter, dirname, join } from "node:path";

/**
 * True when howtorun or any CUJ tells the executor to use the browser (names playwright-cli or skills/browser). Pure.
 * @param howtorun Contents of <subject>/howtorun.md, e.g. "Use playwright-cli per skills/browser/SKILL.md".
 * @param cujs     The loaded CUJs, e.g. [{instruction: "Open the page with playwright-cli"}].
 * @returns Whether the run needs the browser tool.
 */
export function needsBrowser(howtorun: string, cujs: { instruction: string }[]): boolean {
  const re = /playwright-cli|skills\/browser/i;
  return re.test(howtorun) || cujs.some((c) => re.test(c.instruction));
}

/**
 * The node_modules/.bin folder holding michelin's own playwright-cli, nested (global install) or hoisted (project).
 * @param from Module URL to resolve from, e.g. import.meta.url.
 * @returns e.g. "/usr/lib/node_modules/michelin-eval/node_modules/.bin", or null if @playwright/cli cannot resolve.
 */
export function toolBinDir(from: string = import.meta.url): string | null {
  try {
    const pkg = createRequire(from).resolve("@playwright/cli/package.json"); // <node_modules>/@playwright/cli/package.json
    return join(dirname(dirname(dirname(pkg))), ".bin");
  } catch {
    return null;
  }
}

/**
 * Where system Google Chrome (playwright channel "chrome") lives, the same paths playwright-core checks. Pure.
 * @param platform e.g. "darwin", "linux" or "win32".
 * @param env      Environment, read for LOCALAPPDATA, PROGRAMFILES and PROGRAMFILES(X86) on win32.
 * @returns Candidate chrome executable paths; empty on other platforms.
 */
export function chromeCandidates(platform: string, env: Record<string, string | undefined>): string[] {
  if (platform === "darwin") return ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"];
  if (platform === "linux") return ["/opt/google/chrome/chrome"];
  if (platform !== "win32") return [];
  const roots = [env.LOCALAPPDATA, env.PROGRAMFILES, env["PROGRAMFILES(X86)"]].filter((r): r is string => !!r);
  return roots.map((r) => `${r}\\Google\\Chrome\\Application\\chrome.exe`);
}

/**
 * What is missing for the browser tool, as a message with the fix. Pure: file checks go through exists.
 * @param o.binDir From toolBinDir(), e.g. "/srv/michelin/node_modules/.bin", or null.
 * @param o.chrome From chromeCandidates().
 * @param o.exists File check, e.g. existsSync.
 * @param o.root   The michelin folder, e.g. "/srv/michelin/".
 * @returns The problem message, or null when playwright-cli and Chrome are both there.
 */
export function browserProblem(o: {
  binDir: string | null;
  chrome: string[];
  exists: (p: string) => boolean;
  root: string;
}): string | null {
  const bin = o.binDir;
  if (!bin || !["playwright-cli", "playwright-cli.cmd"].some((f) => o.exists(join(bin, f))))
    // .cmd: npm's Windows shim
    return `michelin: playwright-cli not found (package @playwright/cli, a michelin dependency, is missing). Fix: npm install --omit=dev --prefix ${o.root}`;
  if (!o.chrome.some(o.exists))
    return `michelin: Google Chrome not found (playwright-cli opens system Chrome; looked in ${o.chrome.join(", ")}). Fix: install Chrome from https://www.google.com/chrome/ or run: ${join(bin, "playwright-cli")} install-browser chrome`;
  return null;
}

/**
 * PATH with binDir in front, so every executor finds michelin's own playwright-cli. Pure.
 * @param path   Current PATH, e.g. "/usr/bin:/bin", or undefined.
 * @param binDir From toolBinDir(), or null to leave PATH alone.
 * @returns The new PATH.
 */
export function withBinOnPath(path: string | undefined, binDir: string | null): string {
  if (!binDir) return path ?? "";
  return path ? `${binDir}${delimiter}${path}` : binDir;
}

/**
 * The I/O entry: reads <subject>/howtorun.md and, if the run needs the browser, checks playwright-cli and Chrome.
 * @param subject Absolute subject folder, e.g. "/srv/michelin/subjects/toy".
 * @param cujs    The loaded CUJs.
 * @param root    The michelin folder, e.g. "/srv/michelin/".
 * @returns The problem message, or null when nothing is missing or no browser is needed.
 */
export function browserCheck(subject: string, cujs: { instruction: string }[], root: string): string | null {
  const file = join(subject, "howtorun.md");
  const howtorun = existsSync(file) ? readFileSync(file, "utf8") : "";
  if (!needsBrowser(howtorun, cujs)) return null;
  const chrome = chromeCandidates(process.platform, process.env);
  return browserProblem({ binDir: toolBinDir(), chrome, exists: existsSync, root });
}

/**
 * Before any LLM call: throw the fix when the run needs the browser and something is missing, then put michelin's
 * own playwright-cli first on PATH so every executor finds it from its scratch folder.
 * @param subject Absolute subject folder, e.g. "/srv/michelin/subjects/toy".
 * @param loaded  The loaded [path, CUJ] pairs, e.g. [["cujs/a.yaml", {instruction: "..."}]].
 * @param root    The michelin folder, e.g. "/srv/michelin/".
 * @throws Error with browserProblem's message, e.g. "michelin: Google Chrome not found ...".
 */
export function prepareBrowser(subject: string, loaded: (readonly [string, { instruction: string }])[], root: string) {
  const cujs = loaded.map(([, c]) => c);
  const problem = browserCheck(subject, cujs, root);
  if (problem) throw new Error(problem);
  process.env.PATH = withBinOnPath(process.env.PATH, toolBinDir());
}
