// Tests for browser.ts, no LLM: node --test test/browser.test.ts  (or npm test)
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";
import {
  browserCheck,
  browserProblem,
  chromeCandidates,
  needsBrowser,
  toolBinDir,
  withBinOnPath,
} from "../src/run/browser.ts";

test("a run needs the browser when howtorun or a CUJ names playwright-cli or skills/browser", () => {
  assert.equal(needsBrowser("Use playwright-cli per skills/browser", []), true);
  assert.equal(needsBrowser("Run: node subjects/toy/agent.ts", [{ instruction: "Ask the capital" }]), false);
  assert.equal(needsBrowser("Run the app", [{ instruction: "Open the page with playwright-cli" }]), true);
});

test("browserProblem names what is missing and how to fix it", () => {
  const all = { binDir: "/m/node_modules/.bin", chrome: ["/c/chrome"], root: "/m/" };
  assert.equal(browserProblem({ ...all, exists: () => true }), null);
  const noBin = browserProblem({ ...all, exists: (p) => p === "/c/chrome" }) ?? "";
  assert.match(noBin, /playwright-cli/);
  assert.match(noBin, /npm install --omit=dev --prefix \/m\//);
  assert.match(browserProblem({ ...all, binDir: null, exists: () => true }) ?? "", /npm install --omit=dev --prefix/);
  const noChrome = browserProblem({ ...all, exists: (p) => p !== "/c/chrome" }) ?? "";
  assert.match(noChrome, /Google Chrome/);
  assert.match(noChrome, /install-browser chrome/);
});

test("toolBinDir finds this checkout's node_modules/.bin with playwright-cli in it", () => {
  const bin = toolBinDir();
  assert.ok(bin?.endsWith(join("node_modules", ".bin")), String(bin));
  assert.ok(existsSync(join(bin ?? "", "playwright-cli")));
});

test("withBinOnPath prepends the bin folder; null leaves PATH alone", () => {
  assert.equal(withBinOnPath("/usr/bin", "/m/.bin"), `/m/.bin${delimiter}/usr/bin`);
  assert.equal(withBinOnPath(undefined, "/m/.bin"), "/m/.bin");
  assert.equal(withBinOnPath("/usr/bin", null), "/usr/bin");
});

test("chromeCandidates on win32 builds one path per install root", () => {
  const env = { LOCALAPPDATA: "C:\\L", PROGRAMFILES: "C:\\P", "PROGRAMFILES(X86)": "C:\\X" };
  assert.deepEqual(chromeCandidates("win32", env), [
    "C:\\L\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\P\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\X\\Google\\Chrome\\Application\\chrome.exe",
  ]);
  assert.equal(chromeCandidates("darwin", {}).length, 1);
});

test("browserCheck leaves a run that needs no browser alone (the toy subject)", () => {
  assert.equal(browserCheck("subjects/toy", [{ instruction: "Ask the capital" }], "/m/"), null);
});
