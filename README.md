<div align="center">

# Obsidian Task Center

**Plan your week on a board in Obsidian. Each task stays in its original Markdown note.**

[简体中文](README.zh-CN.md) · [English](README.md) · [Install](#install) · [Quick start](#quick-start) · [CLI for AI Agents](#cli-for-ai-agents) · [AI Benchmarks](#ai-agent-benchmarks)

<!-- BEGIN:eval-badges -->

[![Obsidian](https://img.shields.io/static/v1?label=Obsidian&message=1.12.2%2B&color=7c3aed&style=flat-square&labelColor=1e293b&logo=obsidian&logoColor=white)](https://obsidian.md/plugins?id=task-center) [![Release](https://img.shields.io/static/v1?label=Release&message=v2.4.0&color=6c4ee0&style=flat-square&labelColor=1e293b)](https://github.com/CorrectRoadH/obsidian-task-center/releases) [![Platform](https://img.shields.io/static/v1?label=Platform&message=Desktop+%C2%B7+Mobile&color=0f766e&style=flat-square&labelColor=1e293b)](https://obsidian.md/plugins?id=task-center) [![License](https://img.shields.io/static/v1?label=License&message=MIT&color=334155&style=flat-square&labelColor=1e293b)](LICENSE)

<!-- END:eval-badges -->

<br />

<a href="https://obsidian.md/plugins?id=task-center"><img src="assets/install-button.svg" alt="Install in Obsidian" height="48"></a>

</div>

Bring tasks from daily notes, meeting notes, and project pages together. Drag cards on desktop, swipe to complete tasks on mobile, or let an AI agent update the same tasks through the Obsidian CLI.

```markdown
- [ ] Plan the launch #work ⏳ 2026-05-15 📅 2026-05-20 [estimate:: 90m]
    - [ ] Draft release notes [estimate:: 30m]
- [x] Ship the fix ✅ 2026-04-28 [actual:: 45m]
```

![Asked to plan the week, an AI agent merges duplicate todos, breaks the big one into subtasks and schedules them on the Task Center week board](screenshots/plan-week.en.gif)

## Install

1. Search for **Task Center** in **Settings → Community plugins → Browse**, then install and enable it.
2. For **task syntax**, install and enable either [Obsidian Tasks](https://github.com/obsidian-tasks-group/obsidian-tasks) or [Dataview](https://github.com/blacksmithgu/obsidian-dataview).
3. To use **Quick Add**, enable the built-in **Daily notes** plugin and set its **New file location**. Quick Add saves new tasks in today's daily note.

## Quick start

1. Keep writing tasks in any note:

   ```markdown
   - [ ] Review PR #work ⏳ 2026-05-15 [estimate:: 30m]
   - [ ] Renew passport 📅 2026-05-30
   ```

2. Open the board from the ribbon icon, or run **Task Center: Open Task Center** from the command palette.
3. Click `+` on the board, or run **Task Center: Quick add task**:

   ```text
   Review beta feedback #work tomorrow [estimate:: 25m]
   处理发布清单 #work 周六
   ```

   Quick Add understands natural-language dates in English and Chinese (`today`, `tomorrow`, `Saturday`, `next week`, `今天`, `明天`, `周六`, `下周`) and resolves them to ISO dates (`YYYY-MM-DD`) before writing. Type keywords to jump to an existing task, or press Enter to create a new one.

**Everyday interactions:**
- **Desktop**: drag to schedule, nest, or drop; click a card to open details (or dock it on the right in wide panes) and jump to the source Markdown editor; `Ctrl+1~9` switches tabs, `/` searches, `Ctrl/Cmd+Z` undoes recent board writes.
- **Mobile**: tap a card for details, long-press for the action menu, swipe left to complete, swipe right to drop.
- **Hotkeys**: bind your own shortcuts in **Settings → Hotkeys** by searching for "Task Center".

## Why Task Center

![Dragging a card to another day changes only the date in the Markdown note; checking it off adds only the completion mark and date](screenshots/safe-notes.en.gif)

- **Keep your notes intact.** Rescheduling or completing a task updates the relevant fields and preserves tags, wikilinks, block IDs, and unrelated inline fields.
- **Break down projects.** Subtasks inherit their parent's scheduled date and share its card. Schedule a subtask for a different day and it gets its own card on that day.
- **Review your estimates.** Record `[estimate:: 90m]` and `[actual:: 75m]` on tasks and compare totals in each area's header.
- **Build custom views.** Combine lists, grids, week and month calendars, and drop zones using the visual editor or Query DSL. Filter, group, and sort each area independently to see work and personal tasks side by side.

<!-- BEGIN:eval-showcase -->

## AI Agent Benchmarks

Evaluated with [NiceEval](https://niceeval.com) on a **413-note / 669-task** Obsidian vault across **8 natural multi-file workflows** (Codex CLI). Both setups receive the exact same vault, prompts, and host-side outcome rubric — comparing **Vanilla Obsidian** (raw Markdown + core Obsidian CLI) against **Obsidian + Task Center** (plugin CLI + companion Skill):

<p align="center">
<a href="https://github.com/CorrectRoadH/obsidian-task-center/tree/main/experiments/product">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/benchmarks/product-en-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="assets/benchmarks/product-en-light.svg">
  <img alt="AI Agent Product Benchmark: Vanilla Obsidian vs. Obsidian + Task Center" src="assets/benchmarks/product-en-light.svg">
</picture>
</a>
</p>

| Model | Vanilla Obsidian | Obsidian + Task Center | Avg Cost / Task | Wall Time |
| --- | --- | --- | --- | --- |
| GPT-6.3 Astra | 92.1% (4/8 full) | **99.4%** (7/8 full) | $0.27 → $0.25 (-9%) | 17.4m → 16.9m (-3%) |
| Gemini Helium | 92.7% (4/8 full) | **99.4%** (7/8 full) | $0.29 → $0.24 (-17%) | 23.9m → 20.9m (-13%) |
| SWE-2.1 | 84.0% (2/8 full) | **96.1%** (5/8 full) | $0.13 → $0.12 (-9%) | 24.7m → 22.1m (-11%) |
| DeepSeek V4.1 Flash | 76.6% (1/8 full) | **86.0%** (4/8 full) | $0.030 → $0.028 (-6%) | 19.6m → 18.2m (-7%) |
| GPT-6 Luna | 78.9% (1/8 full) | **98.3%** (6/8 full) | $0.0073 → $0.0088 (+20%) | 21.3m → 19.8m (-7%) |

<details>
<summary>Internal development benchmarks: Companion Skill A/B &amp; CLI evolution (v1.11 → v2.4)</summary>

<p align="center">
<a href="https://github.com/CorrectRoadH/obsidian-task-center/tree/main/experiments/dev/ab">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/benchmarks/skill-ab-en-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="assets/benchmarks/skill-ab-en-light.svg">
  <img alt="Companion Skill Frontier (Strict Same-Model Paired Tasks)" src="assets/benchmarks/skill-ab-en-light.svg">
</picture>
</a>
</p>

<p align="center">
<a href="https://github.com/CorrectRoadH/obsidian-task-center/tree/main/experiments/dev/versions">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/benchmarks/evolution-en-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="assets/benchmarks/evolution-en-light.svg">
  <img alt="Plugin CLI &amp; Skill Evolution (v1.11 to v2.4)" src="assets/benchmarks/evolution-en-light.svg">
</picture>
</a>
</p>

</details>

Full per-task breakdowns, Run IDs, and reproduction commands (`niceeval view`) are in [evals/RESULTS.md](evals/RESULTS.md).

<!-- END:eval-showcase -->

## Familiar workflows from other tools

| Tool | What you can do in Task Center |
| --- | --- |
| **Things 3** | Organize tasks with Inbox, Today, Scheduled, Anytime, Future, and Completed views |
| **OmniFocus** | Nest subtasks, navigate up the parent chain, and save custom views |
| **Sunsama / Akiflow / TickTick** | Drag unscheduled tasks onto a week or month calendar and compare estimated time with actual time |
| **Todoist** | Add tasks in natural language and filter by combinations of tags |
| **Obsidian Tasks / Dataview** | Read both task syntaxes and write changes in your preferred format |

## Task syntax

Task Center reads both common Obsidian task syntaxes:

```markdown
- [ ] Tasks emoji style ⏳ 2026-05-15 📅 2026-05-20 ➕ 2026-05-01
- [ ] Dataview style [scheduled:: 2026-05-15] [due:: 2026-05-20] [created:: 2026-05-01]
```

| Meaning | Tasks emoji | Dataview |
| --- | --- | --- |
| Scheduled (when you plan to do it) | `⏳` | `[scheduled::]` |
| Due (hard deadline) | `📅` | `[due::]` |
| Created | `➕` | `[created::]` |
| Completed | `✅` | `[completion::]` |
| Dropped | `❌` | `[cancelled::]` |

Choose which syntax the plugin writes in **Settings → Task Center → Task format flavor**. Dragging, date pickers, Quick Add, and CLI writes all follow this setting. If a line contains the same field in both syntaxes, the emoji field takes precedence.

Estimates and actual time use standard inline fields:

```markdown
[estimate:: 90m] [estimate:: 1h30m] [actual:: 75m]
```

Any tags, inline fields, wikilinks, or block IDs the plugin does not manage are left untouched.

## CLI for AI agents

![Asked to plan the to-dos from a client meeting, an AI agent picks out your own action items, schedules them on the week board and writes them back to the meeting note](screenshots/meeting-notes.en.gif)

Task Center registers commands under Obsidian's built-in CLI (desktop only, requires Obsidian 1.12.2+ with CLI enabled). Both text (default, grep-friendly) and `format=json` outputs are supported.

```bash
obsidian task-center                                   # list all commands & flags
obsidian task-center:today format=compact              # today's agenda
obsidian task-center:next limit=3                      # suggested next tasks
obsidian task-center:brief                             # morning brief with next actions
obsidian task-center:review days=7                     # end-of-day / weekly review
obsidian task-center:stats days=7                      # estimate vs. actual accuracy
```

### Common agent workflows

**Quickly capture a task:**
```bash
obsidian task-center:add text="Review launch checklist" tag='#work' scheduled=tomorrow estimate=30m
```

**Wrap up the day (log time, complete, reschedule leftovers, review):**
```bash
obsidian task-center:actual ref=Tasks/Inbox.md:L42 minutes=45m
obsidian task-center:done ref=Tasks/Inbox.md:L42
obsidian task-center:schedule ref=Tasks/Inbox.md:L48 date=tomorrow
obsidian task-center:review days=1
```

**Backfill a task you already finished:**
```bash
obsidian task-center:add text="Fix staging deploy script" tag='#ops'
obsidian task-center:actual ref=Daily/2026-05-15.md:L12 minutes=40m
obsidian task-center:done ref=Daily/2026-05-15.md:L12 at=2026-05-15
```

### Built for reliable automation

- **Stable references**: `Tasks/Inbox.md:L42` addresses the current line. Run `obsidian task-center:identify ref=Tasks/Inbox.md:L42` (or assign an ID in task details) to get a lasting `uid:…` reference that survives edits and moves. Duplicate IDs block writes by ID instead of guessing.
- **Idempotency & retry keys**: repeating `done` on an already completed task returns `unchanged`. Pass `key=review-01` to `add` to safely retry within the same plugin session.
- **Optimistic concurrency**: read `version` from `show format=json` and pass `if-version=…` when accumulating time deltas (`actual minutes=+15m`).
- **Safe cross-file recovery**: if a cross-file move is interrupted, run **Recover pending move** to inspect both notes and safely roll back the duplicate when both sides match.

Install the companion AI skill so your agent (e.g. Claude Code) knows the full command contract:

```bash
npx skills add CorrectRoadH/obsidian-task-center
```

<details>
<summary>Migrating CLI usage to 2.0</summary>

All list formats now default to 20 open tasks; pass `all` for a full export. Use `status=open` to include in-progress tasks (`status=todo` matches only unchecked `[ ]` tasks). `overdue` includes missed scheduled dates; use `past-deadline` for deadlines alone, and `abandon` to drop a task.

</details>

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| Default query tab | First visible tab | Which tab opens when the board launches |
| Week starts on | Monday | Column order and what counts as "this week" |
| Open Task Center on startup | Off | Open the board automatically when Obsidian starts |
| Stamp created date | On | Add a created date to new tasks |
| Task format flavor | Tasks emoji | Write Tasks emoji fields or Dataview inline fields |
| Use touch controls | Off | Force touch actions and bottom sheets (layout still follows pane width) |

## License

MIT
