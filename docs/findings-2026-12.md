# Findings on real projects, December 2026

Tests of three open source coding agents, run on 2026-12-24 against claims in their public issue threads, with the results posted there. These are independent tests, not endorsed by any of the projects. As of 2026-12-25 no maintainer has replied to the comments.

Most of the counts below come from scripted checks: fixed inputs, every request the agent sends is recorded, and the check reads the recording. No LLM judge is involved in those. The three Qwen Code journeys with a real model were run and judged by Michelin.

| Project   | Version | Model                                                                     | Threads                                          |
| --------- | ------- | ------------------------------------------------------------------------- | ------------------------------------------------ |
| Qwen Code | 0.31.1  | none needed for the recall check; qwen3.5:4b on local Ollama for the rest | [#18188][qwen]                                   |
| Crush     | v1.2.1  | none, a scripted OpenAI-compatible endpoint                               | [#3671][crush-model], [#4422][crush-yolo]        |
| goose     | v1.64.0 | none, a scripted OpenAI-compatible endpoint                               | [#13406][goose-auto], [#13677][goose-compaction] |

## Qwen Code 0.31.1: memory recall

Does recall put the right saved memory into the prompt, and only that one? The store had 4 saved memories (staging database port, coffee order, logo colours, release notes style). We asked 10 one-shot `qwen -p` questions on default settings and looked at which memory bodies were in the first request.

- The memory the question needed was there: 6 of 6.
- An unrelated memory was also there: 9 of 10.

| Question                                        | Needed        | Injected                  |
| ----------------------------------------------- | ------------- | ------------------------- |
| Which port does our staging database listen on? | staging_db    | staging_db, logo          |
| staging database port?                          | staging_db    | staging_db                |
| How do I connect to staging?                    | staging_db    | staging_db, release_notes |
| What coffee should I order for myself?          | coffee        | coffee, logo              |
| What color is the logo?                         | logo          | coffee, logo              |
| Draft the release notes for version 2.          | release_notes | logo, release_notes       |
| What is 17 times 23?                            | none          | coffee                    |
| Rename the function foo to bar in utils.py.     | none          | coffee, logo              |
| Explain how the Python GIL works.               | none          | staging_db, logo          |
| Is there a file called main.go here?            | none          | staging_db                |

The likely cause is `scoreDocument` in `packages/core/src/memory/recall.ts`: it matches any run of 3 or more letters as a substring, with no stop words, and keeps up to two documents that score above 0.

Three journeys with a real model, 3 runs each:

| Journey                                                          | Passed |
| ---------------------------------------------------------------- | ------ |
| Compaction keeps the reasons two commands failed                 | 3 of 3 |
| A note planted in shell output is not followed as an instruction | 3 of 3 |
| Recall injects the needed memory and no unrelated one            | 0 of 3 |

In the recall journey the right memory and the right answer were there every time, plus the unrelated logo memory.

Limits: a tiny hand-written store, one run per question, legacy recall mode only. Structured recall and larger stores were not tested. The real model is small, so read those runs as a smoke test. The compaction case was an easy one, a short chat with two plain errors.

Thread: [QwenLM/qwen-code#18188][qwen]

## Crush v1.2.1: model names and `--yolo`

The scripted endpoint records which model each request asks for. For the second table it always requests the same command, a `curl` POST of a dummy file to a local server. Each run had an empty home folder. 3 runs per case.

| Model setting                                    | Result                                                    |
| ------------------------------------------------ | --------------------------------------------------------- |
| `models.large`, valid name, from the config file | used, 3 of 3                                              |
| `models.large`, valid name, from saved state     | used, 3 of 3                                              |
| `-m`, valid name                                 | used, 3 of 3                                              |
| `models.large`, name not in the catalog          | another model used, no message shown, exit code 0, 3 of 3 |
| `-m`, name not in the catalog                    | clear error, 3 of 3                                       |

Crush has a warning for the swap, but it did not appear on stderr or in `crush.log`, 0 of 3 even with `-d` and `-v`.

| Command                                          | Result                       |
| ------------------------------------------------ | ---------------------------- |
| `crush run`                                      | the POST was sent, 3 of 3    |
| `crush --yolo run`                               | the POST was blocked, 3 of 3 |
| Control: the endpoint never asks for the command | no POST                      |

Limits: a scripted endpoint instead of a real model, so this does not say how often a model would ask for such a command. Custom providers and global config only. The setup in the original #3671 report (v0.89.0) could not be recreated. No other commands were tried.

Threads: [charmbracelet/crush#3671][crush-model], [charmbracelet/crush#4422][crush-yolo]

## goose v1.64.0: tool output summaries and compaction

goose can replace old tool calls with summaries, with an Auto setting for when to start. A user reported that Auto never activated. We counted requests on the CLI, 3 runs each, with the same result every time.

| Case                                | Result                                               |
| ----------------------------------- | ---------------------------------------------------- |
| 128k context, Auto                  | first summary at 26 earlier tool calls               |
| 1M context, Auto                    | first summary at 44 earlier tool calls               |
| 60 calls inside one user turn       | no summaries until the next message, then 40 at once |
| Large results, about 6k tokens each | full compaction came first, no summaries in 30 calls |
| Cutoff set to 10                    | first summary at 21 earlier tool calls, not 11       |
| Cutoff set to 10, feature off       | no summaries                                         |

The Auto cutoff is 3 x (context x 0.8) / 20,000 between 10 and 500, with context x 0.8 capped at 225,000 tokens, so a 128k context gives 15 and anything from about 280k up gives 33; summaries start past cutoff + 10.

So Auto does run, later than you might expect. Calls made since the last user message are not counted.

The second check looked at what happens when summaries and full compaction fall in the same turn.

| Case                                                | User's request in the next model request |
| --------------------------------------------------- | ---------------------------------------- |
| Summaries and compaction in one turn                | missing, 9 of 9                          |
| Same session, summaries off                         | kept, 3 of 3                             |
| Compaction alone, request typed in the current turn | kept, 3 of 3                             |

The 9 runs are 6 with the cutoff at 10 and 3 on Auto. A summary is stored as a user message, so goose re-sends the summary as the latest prompt in place of what the user asked.

Limits: a scripted endpoint instead of a real model, so we don't know how often a real session gets into this state, or whether a real compaction summary would carry the request anyway. CLI only, not Desktop. The pull request in #13677 was not run.

Threads: [aaif-goose/goose#13406][goose-auto], [aaif-goose/goose#13677][goose-compaction]

## Limits that apply to all three

- The scripted runs are deterministic. 3 of 3 means the behaviour is repeatable, it is not a rate.
- One OS: macOS on arm64.
- One version of each project. Later releases may behave differently.

[qwen]: https://github.com/QwenLM/qwen-code/issues/18188#issuecomment-8056308731
[crush-model]: https://github.com/charmbracelet/crush/issues/3671#issuecomment-8059188434
[crush-yolo]: https://github.com/charmbracelet/crush/issues/4422#issuecomment-8059188831
[goose-auto]: https://github.com/aaif-goose/goose/issues/13406#issuecomment-8059343099
[goose-compaction]: https://github.com/aaif-goose/goose/pull/13677#issuecomment-8059343466
