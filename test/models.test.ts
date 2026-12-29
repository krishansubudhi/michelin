// Tests for models.ts, no LLM: node --test test/models.test.ts
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { KILL_GRACE_S, command, llm, parseCliOutput, toSession, type CallOpts } from "../src/llm/models.ts";
import { SETUP } from "../src/llm/schemas.ts";

const base = [
  "-p",
  "--model",
  "claude-opus-5-5",
  "--effort",
  "high",
  "--permission-mode",
  "default",
  "--setting-sources",
  "user",
  "--strict-mcp-config",
  "--output-format",
  "json",
];

test("claude models go through the CLI with --effort, no settings files, no MCP, and JSON output", () => {
  assert.deepEqual(command({ model: "claude-opus-5-5", effort: "high" }), ["claude", base]);
  assert.deepEqual(command({ model: "claude-fable-5-2", effort: "high" })[1].slice(1, 3), [
    "--model",
    "claude-fable-5-2",
  ]);
});

test("no permission bypass by default, judges included; bypass: true opts in", () => {
  const mode = (opts?: CallOpts) => command({ model: "m", effort: "low" }, opts)[1][6];
  assert.deepEqual([mode(), mode({ tools: "" }), mode({ bypass: true })], ["default", "default", "bypassPermissions"]);
});

test("a role schema is passed as --json-schema", () => {
  const [, args] = command({ model: "claude-opus-5-5", effort: "high" }, { schema: SETUP });
  assert.deepEqual(args.slice(0, base.length), base);
  assert.equal(args[base.length], "--json-schema");
  assert.deepEqual(JSON.parse(args[base.length + 1]), SETUP);
});

test('tools: "" turns every tool off', () => {
  const [, args] = command({ model: "claude-opus-5-5", effort: "high" }, { tools: "" });
  assert.deepEqual(args.slice(base.length), ["--tools", ""]);
});

test("llm() sends the prompt over stdin, never in the spawned command line", async () => {
  // A fake claude on PATH records its argv and stdin, then prints a valid result.
  const dir = mkdtempSync(join(tmpdir(), "fake-claude-"));
  writeFileSync(
    join(dir, "claude"),
    `#!/bin/sh\nprintf '%s\\n' "$@" >"${dir}/argv"; cat >"${dir}/stdin"; echo '{"result":"ok","session_id":"s"}'\n`,
  );
  chmodSync(join(dir, "claude"), 0o755);
  const path = process.env.PATH;
  process.env.PATH = `${dir}:${path}`;
  try {
    const prompt = "secret prompt /tmp/michelin/runs/x";
    const r = await llm({ model: "claude-opus-5-5", effort: "high" }, prompt, { logPath: join(dir, "log") });
    assert.equal(r.error, null);
    assert.ok(!readFileSync(join(dir, "argv"), "utf8").includes("secret prompt"));
    assert.equal(readFileSync(join(dir, "stdin"), "utf8"), prompt);
  } finally {
    process.env.PATH = path;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("llm() timeout kills the CLI's whole process tree, grandchildren included", async () => {
  // A fake claude that starts a grandchild `sleep 300`, records its pid, then hangs.
  const dir = mkdtempSync(join(tmpdir(), "fake-claude-"));
  writeFileSync(join(dir, "claude"), `#!/bin/sh\nsleep 300 &\necho $! >"${dir}/pid"\nwait\n`);
  chmodSync(join(dir, "claude"), 0o755);
  const path = process.env.PATH;
  process.env.PATH = `${dir}:${path}`;
  try {
    const r = await llm({ model: "claude-opus-5-5", effort: "high" }, "p", { timeoutS: 1, logPath: join(dir, "log") });
    assert.match(r.error ?? "", /timeout after 1s/);
    const pid = Number(readFileSync(join(dir, "pid"), "utf8"));
    assert.ok(pid > 0);
    await new Promise((ok) => setTimeout(ok, 200));
    assert.throws(() => process.kill(pid, 0), /ESRCH/, "grandchild sleep should be dead");
  } finally {
    process.env.PATH = path;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("llm() timeout kills an agent that left the CLI's process group and ignores SIGTERM", async () => {
  // Like the executor running `opencode run` from its shell: the agent gets its own session (setsid), out of
  // the CLI's group. Both the fake claude and its agent ignore SIGTERM, so only the SIGKILL after the grace stops them.
  const dir = mkdtempSync(join(tmpdir(), "fake-claude-"));
  const agent = `perl -MPOSIX -e '$SIG{TERM}="IGNORE"; setsid(); exec "sleep", "300"'`;
  writeFileSync(
    join(dir, "claude"),
    `#!/bin/sh\ntrap '' TERM\necho $$ >"${dir}/parent"\n${agent} &\necho $! >"${dir}/child"\nwait\n`,
  );
  chmodSync(join(dir, "claude"), 0o755);
  const path = process.env.PATH;
  process.env.PATH = `${dir}:${path}`;
  try {
    const call = llm({ model: "claude-opus-5-5", effort: "high" }, "p", { timeoutS: 2, logPath: join(dir, "log") });
    await new Promise((ok) => setTimeout(ok, 1000));
    const pids = ["parent", "child"].map((f) => Number(readFileSync(join(dir, f), "utf8")));
    assert.match((await call).error ?? "", /timeout after 2s/);
    await new Promise((ok) => setTimeout(ok, KILL_GRACE_S * 1000 + 500));
    for (const pid of pids) assert.throws(() => process.kill(pid, 0), /ESRCH/, `pid ${pid} should be dead`);
  } finally {
    process.env.PATH = path;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("llm() timeout kills a setsid grandchild already re-parented to init, by its run token", async () => {
  // The middle process forks, then exits at once: the grandchild setsid()s, ignores SIGTERM and is re-parented
  // to pid 1 before the timeout, so neither the group kill nor the ps-tree walk can reach it; only the token can.
  const dir = mkdtempSync(join(tmpdir(), "fake-claude-"));
  const gc = `fork and exit; setsid(); $SIG{TERM}="IGNORE"; open F, ">${dir}/gc"; print F $$; close F; exec "sleep", "300"`;
  writeFileSync(join(dir, "claude"), `#!/bin/sh\nperl -MPOSIX -e '${gc}' </dev/null >/dev/null 2>&1\nexec sleep 300\n`);
  chmodSync(join(dir, "claude"), 0o755);
  const path = process.env.PATH;
  process.env.PATH = `${dir}:${path}`;
  try {
    const call = llm({ model: "claude-opus-5-5", effort: "high" }, "p", { timeoutS: 2, logPath: join(dir, "log") });
    await new Promise((ok) => setTimeout(ok, 1000));
    const pid = Number(readFileSync(join(dir, "gc"), "utf8"));
    const ppid = execFileSync("ps", ["-o", "ppid=", "-p", String(pid)], { encoding: "utf8" }).trim();
    if (process.platform === "darwin") assert.equal(ppid, "1", "grandchild should be re-parented to launchd"); // linux may use a subreaper
    assert.match((await call).error ?? "", /timeout after 2s/);
    await new Promise((ok) => setTimeout(ok, KILL_GRACE_S * 1000 + 500));
    assert.throws(() => process.kill(pid, 0), /ESRCH/, `grandchild ${pid} should be dead`);
  } finally {
    process.env.PATH = path;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a wrong model id fails at its call with an error naming the id", async () => {
  // A fake claude answering the way the real one does for an unknown model: exit 1, is_error, subtype "success".
  const dir = mkdtempSync(join(tmpdir(), "fake-claude-"));
  const reply =
    '{"is_error":true,"subtype":"success","api_error_status":404,"result":"There is an issue with the selected model."}';
  writeFileSync(join(dir, "claude"), `#!/bin/sh\ncat >/dev/null; echo '${reply}'; exit 1\n`);
  chmodSync(join(dir, "claude"), 0o755);
  const path = process.env.PATH;
  process.env.PATH = `${dir}:${path}`;
  try {
    const r = await llm({ model: "claude-nope-9", effort: "high" }, "p", { logPath: join(dir, "log") });
    assert.match(r.error ?? "", /^exit 1, claude-nope-9: claude error: There is an issue with the selected model/);
    assert.match(readFileSync(join(dir, "log"), "utf8"), /claude-nope-9/);
  } finally {
    process.env.PATH = path;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("parseCliOutput reads result, structured_output and session_id", () => {
  const out = JSON.stringify({
    result: " hi \n",
    session_id: "abc-123",
    total_cost_usd: 0.25,
    structured_output: { ok: true },
    is_error: false,
  });
  assert.deepEqual(parseCliOutput(out), {
    text: "hi",
    data: { ok: true },
    sessionId: "abc-123",
    costUsd: 0.25,
    error: null,
  });
});

test("parseCliOutput: missing fields are null, a CLI error is an error, non-JSON is an error", () => {
  assert.deepEqual(parseCliOutput('{"result":"x"}'), {
    text: "x",
    data: null,
    sessionId: null,
    costUsd: null,
    error: null,
  });
  assert.match(
    parseCliOutput('{"is_error":true,"subtype":"error_max_turns","session_id":"s"}').error ?? "",
    /error_max_turns/,
  );
  assert.deepEqual(parseCliOutput("API Error: 400"), {
    text: "API Error: 400",
    data: null,
    sessionId: null,
    costUsd: null,
    error: "stdout is not JSON",
  });
});

test("toSession records cost, and the folder only for scratch calls", () => {
  const pick = { model: "claude-opus-5-5", effort: "high" } as const;
  const r = { text: "", data: null, sessionId: "s", ms: 9, costUsd: 0.5, error: null };
  assert.deepEqual(toSession(pick, r, null), { ...pick, sessionId: "s", ms: 9, costUsd: 0.5, error: null });
  assert.equal(toSession(pick, { ...r, cwd: "/tmp/x" }, "bad").cwd, "/tmp/x");
});
