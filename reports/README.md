Public Michelin runs against real agents. Each folder holds the per-run `verdict.json` and `report.html`, the settings used, and a README with the setup, the per-run table and a re-run recipe.

| Date       | Harness                     | Model                         | Quant                  | Runtime        | CUJ                                        | Pass rate | Report                                              |
| ---------- | --------------------------- | ----------------------------- | ---------------------- | -------------- | ------------------------------------------ | --------- | --------------------------------------------------- |
| 2026-12-21 | Hermes Agent v1.0.8 (local) | `qwen3.5:4b` (4.5B, 262K ctx) | `nvfp4` 4-bit (4.0 GB) | Ollama 0.40.17 | One real tool action (`local_tool_action`) | 3/5       | [hermes-local-2026-12-21](hermes-local-2026-12-21/) |

Pass rate is Michelin's verdict: a run passes only if every expectation passes. In the Hermes report, runs 2 and 4 failed because the start of Hermes's first reply was missing from the recording, so the judge could not verify them; no judge saw tool-call markup in the recorded lines of any run. See the report for per-run details.

To add a report, put one folder here named `<harness>-<setup>-<date>` and add a row to this table.
