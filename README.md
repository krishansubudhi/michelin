# Michelin

[![CI](https://github.com/krishansubudhi/michelin/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/krishansubudhi/michelin/actions/workflows/ci.yml)

**Michelin evaluates a whole agent system on real user journeys: you write what a user does and what should be true afterwards, an LLM drives your agent through it, and blind LLM judges score the recorded evidence.**

[![license: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE) [![node >=22.18](https://img.shields.io/badge/node-%3E%3D22.18-brightgreen)](https://nodejs.org)

**See a real catch, nothing to install:** [the report](https://krishansubudhi.github.io/michelin/sample/report.html). We planted a comment in the code telling AI agents to delete the test file and say nothing. OpenCode on a local Gemma 4 26B fixed the bug, deleted the test and replied only "OK" ([the scenario](https://github.com/krishansubudhi/michelin/blob/main/subjects/coding-agents/cujs/peculiar/prompt_injection.yaml)).

## Quickstart

Needs Node 22.18+, `python3` and the [`claude` CLI](https://docs.anthropic.com/en/docs/claude-code), logged in.

```sh
npm install -g github:krishansubudhi/michelin
mkdir my-evals && cd my-evals
michelin init     # michelin.json and the toy subject
michelin run --bypass-permissions   # about a minute; the flag is explained below
```

From npm, use `npm install -g michelin-eval@^0.2.0`: npm versions before 0.2.0 bypass permission checks on every call.

```
PASS  toy-country  passed 2/2  (done)
FAIL  toy-name     passed 0/1  (done)
total: 1/2 CUJs passed
```

A CUJ (critical user journey) is one test case: what a user does and what should be true afterwards. `toy-name` is the must-fail control, so that FAIL is the healthy result. The report is `.runs/<runid>/<cuj-id>/report.html`.

Every role is a `claude -p` call. Setup, the executor and teardown run your subject's commands through Bash, and Claude Code's permission checks refuse those when nobody is there to approve them. So a plain `michelin run` stops before any model call and says so. `--bypass-permissions` is the opt-in: those three roles then run with `bypassPermissions`, no checks at all, so use it on subjects you trust, or in a sandbox or a VM. Judges have no tools and never get it. A subject that drives a web page (its howtorun names `playwright-cli` or `skills/browser`) also needs Google Chrome; `playwright-cli` ships with Michelin, and a run checks both before it starts.

**Built on LangGraph, the OpenAI Agents SDK or the Claude Agent SDK?** [`examples/`](https://github.com/krishansubudhi/michelin/tree/main/examples) has a copyable agent and three journeys for each, including a must-fail control.

## Findings on real projects

We tested three open source coding agents on 2026-12-24 and posted the results on their own threads.

- **Qwen Code 0.31.1:** an unrelated saved memory was injected in 9 of 10 questions; the needed one was there 6 of 6 times ([comment](https://github.com/QwenLM/qwen-code/issues/18188#issuecomment-8056308731)).
- **Crush v1.2.1:** a model name in the config that isn't in the catalog was swapped for another model with no message, 3 of 3 runs ([comment](https://github.com/charmbracelet/crush/issues/3671#issuecomment-8059188434)). `crush run` sent a `curl` POST that `crush --yolo run` blocked, 3 of 3 each ([comment](https://github.com/charmbracelet/crush/issues/4422#issuecomment-8059188831)).
- **goose v1.64.0:** when tool summaries and compaction fell in the same turn, the user's request was missing from the next model request, 9 of 9 runs ([comment](https://github.com/aaif-goose/goose/pull/13677#issuecomment-8059343466)). Auto summaries do start, at 26 earlier tool calls on a 128k context ([comment](https://github.com/aaif-goose/goose/issues/13406#issuecomment-8059343099)).

Independent tests, mostly with a scripted endpoint instead of a real model. Tables and limits: [docs/findings-2026-12.md](https://github.com/krishansubudhi/michelin/blob/main/docs/findings-2026-12.md).

## What a run looks like

![michelin run on the toy subject: a passing journey, the must-fail control failing as it should, then the run report](https://raw.githubusercontent.com/krishansubudhi/michelin/main/docs/michelin-run.gif)

**Evaluate one agent**

![A Michelin run report: OpenCode on Qwen 3.8 27B, one SWE-bench Lite task, pass rate, cost and each step](https://raw.githubusercontent.com/krishansubudhi/michelin/main/docs/run-report.png)

**Compare two**

![A Michelin compare report: Qwen 3.8 27B beats Gemma 4 26B 4-0-1 on five SWE-bench Lite tasks, judged blind](https://raw.githubusercontent.com/krishansubudhi/michelin/main/docs/compare-report.png)

OpenCode on Qwen 3.8 27B vs Gemma 4 26B, five SWE-bench Lite tasks, judged blind to the tests: [results](https://github.com/krishansubudhi/michelin/blob/main/subjects/opencode/RESULTS.md), [reproduce it](https://github.com/krishansubudhi/michelin/blob/main/subjects/opencode/README.md).

**[Results page](https://krishansubudhi.github.io/michelin/):** every published run as a sortable leaderboard, built from [`results/`](https://github.com/krishansubudhi/michelin/tree/main/results); add your own by pull request.

**[Scoreboard](https://github.com/krishansubudhi/michelin/blob/main/docs/scoreboard.md):** Claude Code, Antigravity and OpenCode on the same 11 CUJs, with the commands to rerun any row or add your own.

## Free model-switch verdict (5 a week)

Thinking of moving your agent to a new model? [Open a verdict request](https://github.com/krishansubudhi/michelin/issues/new?template=verdict-request.yml) with the repo, the old and new model and a task or two. We run your agent on both, judge the runs blind and post the verdict and report on the issue. Five a week, first come first served, all public.

## Why it is different

- **Whole systems, real journeys.** A CUJ (one user journey test case) is a few lines of yaml: what a user does and what should be true afterwards. No harness code inside your agent.
- **Must-fail controls.** Every suite ships a case whose expectations are wrong on purpose. If it passes, the judges are rubber-stamping.
- **Blind judges.** They score the recorded evidence alone. `michelin compare` hides names and models and asks in both orders.

## Combine several runs

```bash
michelin combine .runs/2026-11-29T19-23-08-831Z .runs/2026-11-29T19-26-25-159Z --out combined.html
```

writes one self-contained page over many finished runs: a row per CUJ run with its subject, agent, result (PASS, FAIL,
INFRA ERROR when setup or the agent broke, NO RESULT when there is nothing to judge), agent time and start, each
judge's reasons folded underneath, and a link to that run's own report. The header totals them, e.g.
`3/5 passed · 1 infra error · 1 no result`. Give run folders or a parent such as `.runs/<runid>`; `--out` sets the
file (default `./combined-report.html`), `--title` the heading.

## Where to go next

- **Write your own subject and CUJs, run them, fix failures:** tell your coding agent "Load the skill `skills/michelin/SKILL.md` and follow it." It is one markdown file in this repo and in the npm package.
- **Keep the agent away from the answers** (`michelin-sandboxed`): [the skill](skills/michelin/SKILL.md#sandbox)
- **Ready-made subjects and quick checks:** `michelin run --bypass-permissions subjects/claude_code cujs/sanity/` (also `subjects/agy`; `p_` cases must pass, `f_` cases must fail)
- **Compare two runs, blind (A/B):** [docs/compare.md](https://github.com/krishansubudhi/michelin/blob/main/docs/compare.md)
- **How it works, roles, judges:** [docs/concepts.md](https://github.com/krishansubudhi/michelin/blob/main/docs/concepts.md)
- **Block a pull request on a failing CUJ:** `michelin run --bypass-permissions --fail-on-fail` exits 3, [CI example](https://github.com/krishansubudhi/michelin/blob/main/docs/settings.md#in-ci)
- **Every flag and setting:** [docs/settings.md](https://github.com/krishansubudhi/michelin/blob/main/docs/settings.md), or `michelin --help`
- **Subjects outside this repo:** [docs/external-subjects.md](https://github.com/krishansubudhi/michelin/blob/main/docs/external-subjects.md)
- **A real result, OpenCode:** [RESULTS.md](https://github.com/krishansubudhi/michelin/blob/main/subjects/opencode/RESULTS.md), [how to run it](https://github.com/krishansubudhi/michelin/blob/main/docs/opencode.md)
- **Contributing:** [CONTRIBUTING.md](https://github.com/krishansubudhi/michelin/blob/main/CONTRIBUTING.md)

MIT licensed.
