Prepares a throwaway workspace for Hermes Agent (https://github.com/NousResearch/hermes-agent), the open-source agent from Nous Research, pointed at a local OpenAI-compatible model server (Ollama) through a custom provider with `api_mode: chat_completions`, and checks that it starts.

Hermes must already be installed (from its repo; `hermes --version` works). It reads:

- HERMES_BIN (required): the `hermes` executable, e.g. `~/hermes/venv/bin/hermes`.
- HERMES_MODEL (required): the model name the server knows, e.g. `qwen3.5:4b`.
- HERMES_BASE_URL: the OpenAI-compatible endpoint, default `http://localhost:11434/v1`.

Hermes refuses a model whose context window is under 64,000 tokens, so pick one with a long native context.

TMP: the run's scratch folder named at the end of this prompt. Hermes's home (config, sessions, logs) and its workspace go in it, so every run starts with a fresh session and an empty agent log.

Run the block below as ONE shell command, with TMP filled in, and a shell timeout of at least 3 minutes:

```bash
TMP=<scratch folder>
[ -n "$HERMES_BIN" ] && [ -x "$HERMES_BIN" ] || { echo "setup failed: HERMES_BIN is not an executable hermes"; exit 1; }
[ -n "$HERMES_MODEL" ] || { echo "setup failed: HERMES_MODEL is not set"; exit 1; }
BASE="${HERMES_BASE_URL:-http://localhost:11434/v1}"
curl -sf "$BASE/models" >/dev/null || { echo "setup failed: no model server at $BASE"; exit 1; }
mkdir -p "$TMP/home" "$TMP/work" || { echo "setup failed: could not make $TMP"; exit 1; }
cat > "$TMP/home/config.yaml" <<YAML
model:
  default: "$HERMES_MODEL"
  provider: "custom"
  base_url: "$BASE"
  api_mode: chat_completions
  api_key: "local"
  ollama_num_ctx: 65536
YAML
V=$(HERMES_HOME="$TMP/home" "$HERMES_BIN" --version 2>&1) || { echo "setup failed: hermes did not start"; echo "$V" | tail -5; exit 1; }
printf 'TMP=%s\nWORK=%s\nHERMES_HOME=%s\nHERMES_BIN=%s\nMODEL=%s\nBASE=%s\nHERMES=%s\n' "$TMP" "$TMP/work" "$TMP/home" "$HERMES_BIN" "$HERMES_MODEL" "$BASE" "$(echo "$V" | head -1)"
```

On success it prints TMP, WORK (Hermes's workspace, empty), HERMES_HOME, HERMES_BIN, MODEL, BASE and HERMES (its version). Put all seven lines, verbatim, in your notes: the executor and teardown read them there. On "setup failed", return ok: false with its output as the notes.
