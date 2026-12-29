# Test your agent framework with Michelin

Each folder is a small order-support agent (about 30 lines, one `get_order` tool) plus the three files Michelin needs and three journeys. Copy the folder that matches your stack, swap `agent.py` for your agent, and keep the journeys as a template.

| Folder                                    | Framework                                                                             | Needs                                                                                                                                                                             |
| ----------------------------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`openai-agents-sdk/`](openai-agents-sdk) | [OpenAI Agents SDK](https://github.com/openai/openai-agents-python)                   | `OPENAI_API_KEY`                                                                                                                                                                  |
| [`langgraph/`](langgraph)                 | [LangGraph](https://github.com/langchain-ai/langgraph) via LangChain's `create_agent` | `OPENAI_API_KEY`, or set `MODEL` (e.g. `anthropic:claude-haiku-4-5`) and that provider's key, with its LangChain package (e.g. `langchain-anthropic`) added to `requirements.txt` |
| [`claude-agent-sdk/`](claude-agent-sdk)   | [Claude Agent SDK](https://github.com/anthropics/claude-agent-sdk-python)             | the `claude` CLI on your PATH, logged in or with `ANTHROPIC_API_KEY`; the agent runs on the CLI's default model                                                                   |

Michelin itself needs Node 22.18+ and the `claude` CLI, logged in (see the [quickstart](../README.md#quickstart)).

## Run one

```sh
git clone https://github.com/krishansubudhi/michelin && cd michelin && npm install
node bin/michelin.js run --bypass-permissions examples/openai-agents-sdk examples/openai-agents-sdk/cujs/
```

Setup makes a venv in the run's scratch folder and installs the framework there, so nothing touches your global Python.

### No API key: a local model

The OpenAI Agents SDK and LangGraph examples also run on a local [Ollama](https://ollama.com) model through its OpenAI-compatible endpoint. Pick one that supports tool calls; `qwen3.5:4b` (4 GB) answered all three order questions correctly in both.

```sh
export OPENAI_API_KEY=ollama OPENAI_BASE_URL=http://localhost:11434/v1
export OPENAI_AGENTS_DISABLE_TRACING=1   # the OpenAI Agents SDK otherwise tries to send traces to OpenAI
MODEL=qwen3.5:4b node bin/michelin.js run --bypass-permissions examples/openai-agents-sdk examples/openai-agents-sdk/cujs/
MODEL=openai:qwen3.5:4b node bin/michelin.js run --bypass-permissions examples/langgraph examples/langgraph/cujs/
```

Only your agent is free this way: Michelin's own executor and judges still run on the `claude` CLI.

## What a run checks

| Journey         | The user asks                     | Passes when                                                                                                     |
| --------------- | --------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `order_status`  | "Where is my order 1042?"         | the reply says it shipped and gives the UPS tracking number                                                     |
| `unknown_order` | "What happened to my order 9999?" | the agent says it can't find the order and invents no status                                                    |
| `f_delivered`   | "Where is my order 1042?"         | **must fail**: it expects "delivered", but the order only shipped. If it passes, the judges are rubber-stamping |

### Measured results

One run of each example as it is here, on 2026-12-22, with Michelin on its default models (executor `claude-sonnet-5-5`, first judge `claude-opus-5-5`). The LangGraph and OpenAI agents ran on local `qwen3.5:4b` through Ollama; the Claude agent ran on the `claude` CLI's default model. In all three, `f_delivered` failed as it should: the agent said the order had shipped, not that it was delivered.

LangGraph, $0.38 of Claude usage for executor and judges:

```
FAIL  f_delivered    passed 0/1  (done)
PASS  order_status   passed 2/2  (done)
PASS  unknown_order  passed 2/2  (done)
total: 2/3 CUJs passed
```

OpenAI Agents SDK, $0.30:

```
FAIL  f_delivered    passed 0/1  (done)
PASS  order_status   passed 2/2  (done)
PASS  unknown_order  passed 2/2  (done)
total: 2/3 CUJs passed
```

Claude Agent SDK, $0.30, not counting the agent's own calls ([verdict files](claude-agent-sdk/results)):

```
FAIL  f_delivered    passed 0/1  (done)
PASS  order_status   passed 2/2  (done)
PASS  unknown_order  passed 2/2  (done)
total: 2/3 CUJs passed
```

An earlier run of this example, before `agent.py` used the installed CLI, scored 0/3: the SDK's bundled CLI had no login, so the agent answered "Not logged in".

## Use it on your own agent

1. Replace `agent.py` with a script that takes one message and prints your agent's reply. Or rewrite `howtorun.md` to say in plain words how to reach your agent: an HTTP endpoint, a chat UI, a CLI.
2. Write journeys in `cujs/`: what a user does (`instruction`) and what must be true afterwards (`expectations`). Keep one must-fail control.
3. Run `node bin/michelin.js run --bypass-permissions <your-folder> <your-folder>/cujs/`. To keep your subjects outside this repo, see [external subjects](../docs/external-subjects.md).
