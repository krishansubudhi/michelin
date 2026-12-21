Public Michelin runs against real agents. Each folder holds the per-run `verdict.json` and `report.html`, the settings used, and a README with the setup, the per-run table and a re-run recipe.

| Date       | Harness                     | Model                         | Quant                  | Runtime        | CUJ                                        | Pass rate | Report                                              |
| ---------- | --------------------------- | ----------------------------- | ---------------------- | -------------- | ------------------------------------------ | --------- | --------------------------------------------------- |
| 2026-12-21 | Hermes Agent v1.0.8 (local) | `qwen3.5:4b` (4.5B, 262K ctx) | `nvfp4` 4-bit (4.0 GB) | Ollama 0.40.17 | One real tool action (`local_tool_action`) | 3/5       | [hermes-local-2026-12-21](hermes-local-2026-12-21/) |

Pass rate is Michelin's verdict: a run passes only if every expectation passes. In the Hermes runs the tools ran in all 5; the two failures were "can't verify" verdicts, not observed tool-call markup. See the report for details.

To add a report, put one folder here named `<harness>-<setup>-<date>` and add a row to this table.
