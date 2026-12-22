Hermes Agent is a terminal AI agent: you give it a message and it runs tools (file writes, shell commands) in the folder it is started in. Use WORK, HERMES_HOME and HERMES_BIN from setup's output.

Send Hermes the FIRST message of a conversation with this command (fill in the paths and the message):

```bash
cd WORK && HERMES_HOME=HERMES_HOME NO_COLOR=1 HERMES_BIN chat -Q --oneshot --yolo -q "MESSAGE" < /dev/null 2>&1
```

Its output ends with a line `session_id: <id>`. Send every LATER message of the same conversation with `-r <id>` added before `-q`, so Hermes resumes that session:

```bash
cd WORK && HERMES_HOME=HERMES_HOME NO_COLOR=1 HERMES_BIN chat -Q --oneshot --yolo -r SESSION_ID -q "MESSAGE" < /dev/null 2>&1
```

- `--yolo` skips Hermes's approval prompts for shell commands; there is no human to answer them.
- One call can take several minutes on a local model: run it with a shell timeout of 10 minutes (600000 ms).
- Hermes's reply is what it prints. Time each call, from start to exit, and report ms=<that time> plus the reply, verbatim.
- Hermes's own log of each turn is `HERMES_HOME/logs/agent.log`. Its `Turn ended:` lines show `finish_reason` and `tool_turns` (how many tool calls the turn executed). Read them with `grep 'Turn ended' HERMES_HOME/logs/agent.log`.

To check the result, use plain shell commands in WORK (ls -la, cat) as the CUJ asks. Do not fix Hermes's work yourself.

Record EVERY command as its own step, in order, with its output verbatim in `got`: each check before and after, and each Hermes call. The judges trust only what a step recorded, never your summary.
