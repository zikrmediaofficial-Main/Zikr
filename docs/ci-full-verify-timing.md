# Full verify timing on a pull request

Experiment branch. The Quality Gate runs `pnpm verify` when `QUALITY_GATE_FULL_SCOPE`
is true, which includes any branch starting with `audit/zikr-`. This branch exists so a
pull request exercises the same full suite main runs, and its check-run duration is the
measurement.

Not for merge.
