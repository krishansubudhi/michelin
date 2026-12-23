# Michelin

**Michelin evaluates a whole agent system on real user journeys: you write what a user does and what should be true afterwards, an LLM drives your agent through it, and blind LLM judges score the recorded evidence.**

[![license: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE) [![node >=22.18](https://img.shields.io/badge/node-%3E%3D22.18-brightgreen)](https://nodejs.org)

## Quickstart

Needs Node 22.18+, `python3` and the [`claude` CLI](https://docs.anthropic.com/en/docs/claude-code), logged in.

```sh
npm install -g michelin-eval
mkdir my-evals && cd my-evals
michelin init     # michelin.json and the toy subject
michelin run      # about a minute
```

```
PASS  toy-country  passed 2/2  (done)
FAIL  toy-name     passed 0/1  (done)
total: 1/2 CUJs passed
```

A CUJ (critical user journey) is one test case: what a user does and what should be true afterwards. `toy-name` is the must-fail control, so that FAIL is the healthy result. The report is `.runs/<runid>/<cuj-id>/report.html`.

Every role is a `claude -p` call with `bypassPermissions`: run subjects you don't trust in a sandbox or a VM. A subject that drives a web page (its howtorun names `playwright-cli` or `skills/browser`) also needs Google Chrome; `playwright-cli` ships with Michelin, and a run checks both before it starts.

**Built on LangGraph, the OpenAI Agents SDK or the Claude Agent SDK?** [`examples/`](examples) has a copyable agent and three journeys for each, including a must-fail control.

![michelin run on the toy subject: a passing journey, the must-fail control failing as it should, then the run report](docs/michelin-run.gif)

**Evaluate one agent**

![A Michelin run report: OpenCode on Qwen 3.8 27B, one SWE-bench Lite task, pass rate, cost and each step](docs/run-report.png)

**Compare two**

![A Michelin compare report: Qwen 3.8 27B beats Gemma 4 26B 4-0-1 on five SWE-bench Lite tasks, judged blind](docs/compare-report.png)

OpenCode on Qwen 3.8 27B vs Gemma 4 26B, five SWE-bench Lite tasks, judged blind to the tests: [results](subjects/opencode/RESULTS.md), [reproduce it](subjects/opencode/README.md).

**[Results page](https://krishansubudhi.github.io/michelin/):** every published run as a sortable leaderboard, built from [`results/`](results); add your own by pull request.

**[Scoreboard](docs/scoreboard.md):** Claude Code, Antigravity and OpenCode on the same 11 CUJs, with the commands to rerun any row or add your own.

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
- **Ready-made subjects and quick checks:** `michelin subjects/claude_code cujs/sanity/` (also `subjects/agy`; `p_` cases must pass, `f_` cases must fail)
- **Compare two runs, blind (A/B):** [docs/compare.md](docs/compare.md)
- **How it works, roles, judges:** [docs/concepts.md](docs/concepts.md)
- **Every flag and setting:** [docs/settings.md](docs/settings.md), or `michelin --help`
- **Subjects outside this repo:** [docs/external-subjects.md](docs/external-subjects.md)
- **A real result, OpenCode:** [RESULTS.md](subjects/opencode/RESULTS.md), [how to run it](docs/opencode.md)
- **Contributing:** [CONTRIBUTING.md](CONTRIBUTING.md)

MIT licensed.
