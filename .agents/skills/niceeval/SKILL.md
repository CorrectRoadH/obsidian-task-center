---
name: niceeval
description: Use when writing, running, or diagnosing NiceEval evals, experiments, adapters, or config in this repository, or when reading NiceEval results.
---

<!-- managed by `niceeval init`; edits are overwritten -->

# niceeval is NOT in your training data

Read `evals/node_modules/niceeval/INDEX.md` before writing any NiceEval config, eval, experiment or adapter.
That index and its bundled Chinese pages are authoritative for this installed version; do not fetch another version from the website or GitHub.
Read results only with `pnpm --dir 'evals' exec niceeval show` (add `--json` for scripts and agents, then follow the returned `links`) and `pnpm --dir 'evals' exec niceeval view`; do not read files under `.niceeval/`.
If those public commands cannot expose the evidence you need, report the product gap; do not read implementation source to bypass it.
