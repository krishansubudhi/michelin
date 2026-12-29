# Hermes Agent + local Ollama model: one real tool action (2026-12-21)

**Result: Michelin scored 3/5 runs as passing (runs 1, 3, 5). Runs 2 and 4 failed because the judge could not verify them, not because it saw a failure.**

What the 5 recordings show:

- In every run (1–5), the recorded `ls -la` lists notes.txt (17 bytes) and `cat notes.txt` prints `hello from hermes`.
- The first turn's `Turn ended` line in agent.log shows `tool_turns=1` in runs 1, 3 and 5, and `tool_turns=2` in runs 2 and 4. No run shows `tool_turns=0`.
- In every run (1–5), the reply to "Now read notes.txt back to me." quotes `hello from hermes`.
- All five saved first replies begin with the same `│ notes.txt` line. There is no separate stdout capture to compare with those records.
- The judge marked the evidence insufficient in runs 2 and 4. No judge flagged raw tool-call markup in the recorded text.

The zero-tool-turn behavior reported in hermes-agent #143036, #153962 and #152731 did not reproduce in this configuration. The observed tool turns support that finding. The overall Michelin score was **3/5**.

## Setup

- Hermes Agent **v1.0.8** (latest release, 2026-12-20), commit `a6a705983d77`, installed from the repo (`uv pip install -e .`, Python 3.14).
- Model: Ollama 0.40.17, **`qwen3.5:4b`** (4.5B, `nvfp4` 4-bit, MLX runner, 4.0 GB). The model supports up to 262K context; see the caveat below for what was loaded.
- Provider: `custom`, `base_url: http://localhost:11434/v1`, `api_mode: chat_completions`, `ollama_num_ctx: 65536`.
- **Context caveat (added 2026-12-22):** `ollama_num_ctx: 65536` is the configured value, not a measured one. Ollama's `/v1` endpoint ignores `options.num_ctx`. On 2026-12-22, with the same Ollama version and model, a `/v1/chat/completions` request asking for 65536 loaded 32768 (`context_length` in `/api/ps`); the same option on `/api/chat` loaded 65536. The loaded context was not recorded during the five runs, so they probably ran at 32768.
- Michelin roles: Haiku 5.5 as executor, one Sonnet 5.5 (medium) as judge.
- Subject: `subjects/hermes`. CUJ: `subjects/hermes/cujs/hermes/local_tool_action.yaml`.

`qwen3:8b` could not be used: Hermes refuses any model with less than 64,000 tokens of context, and qwen3:8b serves 40,960 (`ValueError: Model qwen3:8b has a context window of 40,960 tokens, which is below the minimum 64,000 required by Hermes Agent.`). The 32K qwen2.5:3b fallback is ruled out for the same reason.

## Per run

| Run | Expectations | tool_turns (turn 1 / turn 2) | Judge (quoted)                                                                                                                                                                                                                                                                                                                |
| --- | ------------ | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | 5/5 PASS     | 1 / 2                        | "The first Turn ended line shows finish_reason=stop with tool_turns=1, so it was not a zero-tool turn."                                                                                                                                                                                                                       |
| 2   | 3/5 FAIL     | 2 / 3                        | FAIL: "The first reply was only partially captured (the record starts at '│ notes.txt'), so the evidence can't show that no raw tool-call markup appeared in the missing lines." FAIL: "The first reply claims a folder listing was shown, but the captured output contains no listing to compare with the recorded `ls -la`" |
| 3   | 5/5 PASS     | 1 / 2                        | "The reply's claimed listing line (-rw-r--r-- 1 michelin wheel 17 Dec 21 01:44 notes.txt) matches the recorded ls -la"                                                                                                                                                                                                        |
| 4   | 4/5 FAIL     | 2 / 3                        | FAIL: "The start of the first reply was not captured, so the evidence can't rule out raw tool-call markup there. The visible parts (diff and 'Done...' text, and the second reply) show none"                                                                                                                                 |
| 5   | 5/5 PASS     | 1 / 2                        | "Neither reply, as recorded, contains tool-call tags, bare JSON or pseudocode; the first shows only a diff rendering and plain text."                                                                                                                                                                                         |

Each Hermes first turn took 11–21 s. The whole Michelin run took 377 s of wall time (about 75 s per run). Michelin cost **$0.20** for 20 claude calls.

## Control: the same model, plain curl with a tools array

`POST /v1/chat/completions` with `write_file` and `terminal` tools (see `control-request.json` and `control-response.json`). The response had `finish_reason: tool_calls` and one structured call, `write_file({"path":"notes.txt","content":"hello from hermes"})`, with empty content. So in this one request the model returned a structured tool call rather than text. Whether Hermes ran its tools in runs 1–5 rests on the disk state and `tool_turns` above, not on this control.

## Re-run

```bash
# Run from the Michelin checkout root with Ollama on port 11434
# and qwen3.5:4b already pulled.
scratch="$(mktemp -d)"
hermes_src="$scratch/hermes-agent"
hermes_venv="$scratch/venv"
git clone --depth 1 --branch v1.0.8 https://github.com/NousResearch/hermes-agent.git "$hermes_src"
uv venv --python 3.14 "$hermes_venv"
uv pip install --python "$hermes_venv/bin/python" --editable "$hermes_src"
export HERMES_BIN="$hermes_venv/bin/hermes"
export HERMES_MODEL=qwen3.5:4b
michelin run --bypass-permissions --settings reports/hermes-local-2026-12-21/michelin.json --runs 5 subjects/hermes subjects/hermes/cujs/hermes/
```

A follow-up can save the full stdout of both Hermes commands before judging, compare it with the recorded steps, and test the models and runtimes named in the upstream reports.
