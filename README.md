<div align="center">

# Obsidian Task Center

**Plan your week on a board in Obsidian. Each task stays in its original Markdown note.**

[简体中文](README.zh-CN.md) · [English](README.md) · [Install](#install) · [Quick start](#quick-start) · [CLI for AI Agents](#cli-for-ai-agents) · [AI Benchmarks](#ai-agent-benchmarks)

<!-- BEGIN:eval-badges -->

[![Obsidian](https://img.shields.io/static/v1?label=Obsidian&message=1.12.2%2B&color=7c3aed&style=flat-square&labelColor=1e293b&logo=obsidian&logoColor=white)](https://obsidian.md/plugins?id=task-center) [![Release](https://img.shields.io/static/v1?label=Release&message=v2.4.0&color=6c4ee0&style=flat-square&labelColor=1e293b)](https://github.com/CorrectRoadH/obsidian-task-center/releases) [![Platform](https://img.shields.io/static/v1?label=Platform&message=Desktop+%C2%B7+Mobile&color=0f766e&style=flat-square&labelColor=1e293b)](https://obsidian.md/plugins?id=task-center) [![License](https://img.shields.io/static/v1?label=License&message=MIT&color=334155&style=flat-square&labelColor=1e293b)](LICENSE)

[![With Skill](https://img.shields.io/static/v1?label=With+Skill&message=93.8%25+%E2%86%92+100.0%25&color=16a34a&style=flat-square&labelColor=1e293b)](#ai-agent-benchmarks) [![Skill Efficiency](https://img.shields.io/static/v1?label=Skill+Efficiency&message=up+to+-35%25+reqs+%C2%B7+-55%25+tokens&color=2563eb&style=flat-square&labelColor=1e293b)](#ai-agent-benchmarks) [![Version Gain](https://img.shields.io/static/v1?label=v1.11+%E2%86%92+v2.4&message=%2B39+pts+%28100.0%25%29&color=0891b2&style=flat-square&labelColor=1e293b)](#ai-agent-benchmarks) [![Evaluated with NiceEval](https://img.shields.io/static/v1?label=Evaluated+with&message=NiceEval&color=6366f1&style=flat-square&labelColor=1e293b)](https://niceeval.com)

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

![Week drag demo](screenshots/week-drag.gif)

![Month drag demo](screenshots/month-drag.gif)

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

- **Keep your notes intact.** Rescheduling or completing a task updates the relevant fields and preserves tags, wikilinks, block IDs, and unrelated inline fields.
- **Break down projects.** Subtasks inherit their parent's scheduled date and share its card. Schedule a subtask for a different day and it gets its own card on that day.
- **Review your estimates.** Record `[estimate:: 90m]` and `[actual:: 75m]` on tasks and compare totals in each area's header.
- **Build custom views.** Combine lists, grids, week and month calendars, and drop zones using the visual editor or Query DSL. Filter, group, and sort each area independently to see work and personal tasks side by side.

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

<!-- BEGIN:eval-showcase -->

### AI Agent Benchmarks

Evaluated with [NiceEval](https://niceeval.com) across **10 multi-step tasks** on a **100+-note / 200+-task** Obsidian vault (Codex CLI). All comparisons hold the vault, rubric, and harness constant:

#### Companion Skill Impact (Baseline vs. With Skill)

| Model (Codex CLI) | Baseline | With Skill | Requests (Base → Skill) | Tokens (Base → Skill) |
| --- | --- | --- | --- | --- |
| GPT-6.3 Astra | 949/1010 (94.0%) | **1006/1010 (99.6%)** | 84 → 75 (-11%) | 414k → 408k (-2%) |
| DeepSeek V4.1 Flash | 947/1010 (93.8%) | **910/910† (100.0%)** | 234 → 151 (-35%) | 1.18M → 529k (-55%) |
| Muse Ember 1.1 | 969/1010 (95.9%) | **1010/1010 (100.0%)** | 265 → 217 (-18%) | 723k → 519k (-28%) |

> † One attempt (`multi-turn-sprint-planning`) hit the 600s timeout; all 9 completed tasks scored 100%.

**What changes with the Skill:**
- **Zero blind Markdown edits**: baseline models frequently bypass the CLI, breaking Dataview flavor (`78/100`), omitting persistent `tc-id` (`90/103`), and skipping `if-version` optimistic locks (`92/100`); mounting the skill lifts completed assertions to **100%**.
- **Up to 64% fewer requests on complex Query DSL & project setup**: `39 → 14` on DeepSeek and `13 → 5` on Astra for multi-area query layouts; `55 → 26` on Muse for project bootstrap.
- **Up to 55% lower token consumption**: `1.18M → 529k` on DeepSeek V4.1 Flash and `723k → 519k` on Muse Ember 1.1.

#### Plugin CLI & Skill Evolution (`v1.11.0 → v2.4.0`)

Same model (`gpt-6.3-astra`), same Codex CLI harness — only the built `obsidian-task-center` release and its companion skill change:

| Release | Score | Δ Score | Requests | Tokens | Milestone |
| --- | --- | --- | --- | --- | --- |
| `v1.11.0` | 971/1010 (96.1%) | — | 77 | 418k | Pre-2.0 CLI baseline (before `today`/`overdue`/`all`/`status=open`) |
| `v2.0.0` | 971/1010 (96.1%) | 0 | 79 | 431k | Unified scopes, `status=open`, `abandon`, and updated Skill |
| `v2.3.0` | 999/1010 (98.9%) | **+28** | 83 | 441k | `identify` / persistent `uid`, `if-version` lock, `key` & `effectiveStatus` |
| `v2.4.0` | **1010/1010 (100.0%)** | **+11** | **71** | **393k** | Cross-bullet parent linkage & terminal inheritance fix (2.3.1+) |

<details>
<summary>Per-task score & request breakdown (10 tasks)</summary>

**Release progression by task (score · requests)**

| Eval | `v1.11.0` | `v2.0.0` | `v2.3.0` | `v2.4.0` |
| --- | --- | --- | --- | --- |
| `advanced-query-layouts-and-updates` | 89/100 (6r) | 89/100 (6r) | 89/100 (6r) | 100/100 (5r) |
| `ambiguous-refs-conflict-and-multi-ops` | 100/100 (7r) | 100/100 (6r) | 100/100 (8r) | 100/100 (7r) |
| `buried-clues-backfill-and-review` | 94/100 (12r) | 94/100 (17r) | 100/100 (13r) | 100/100 (12r) |
| `cross-file-triage-and-nesting` | 92/103 (8r) | 92/103 (6r) | 103/103 (6r) | 103/103 (5r) |
| `custom-query-views-dsl` | 100/100 (6r) | 100/100 (5r) | 100/100 (6r) | 100/100 (5r) |
| `end-of-day-wrapup` | 107/107 (8r) | 107/107 (8r) | 107/107 (10r) | 107/107 (7r) |
| `large-vault-inventory-and-noise-filtering` | 100/100 (5r) | 100/100 (7r) | 100/100 (6r) | 100/100 (6r) |
| `mixed-format-and-error-recovery` | 100/100 (5r) | 100/100 (5r) | 100/100 (7r) | 100/100 (5r) |
| `multi-turn-sprint-planning` | 100/100 (9r) | 100/100 (12r) | 100/100 (11r) | 100/100 (11r) |
| `project-bootstrap-content-and-dashboard` | 89/100 (11r) | 89/100 (7r) | 100/100 (10r) | 100/100 (8r) |

**Skill A/B by task (score · requests)**

| Eval | GPT-6.3 Astra Base | GPT-6.3 Astra Skill | DeepSeek V4.1 Flash Base | DeepSeek V4.1 Flash Skill | Muse Ember 1.1 Base | Muse Ember 1.1 Skill |
| --- | --- | --- | --- | --- | --- | --- |
| `advanced-query-layouts-and-updates` | 100/100 (13r) | 100/100 (5r) | 100/100 (39r) | 100/100 (14r) | 100/100 (39r) | 100/100 (24r) |
| `ambiguous-refs-conflict-and-multi-ops` | 100/100 (10r) | 100/100 (7r) | 100/100 (27r) | 100/100 (15r) | 100/100 (24r) | 100/100 (20r) |
| `buried-clues-backfill-and-review` | 92/100 (8r) | 100/100 (10r) | 92/100 (21r) | 100/100 (21r) | 92/100 (15r) | 100/100 (26r) |
| `cross-file-triage-and-nesting` | 90/103 (5r) | 103/103 (6r) | 90/103 (26r) | 103/103 (15r) | 90/103 (21r) | 103/103 (23r) |
| `custom-query-views-dsl` | 96/100 (10r) | 96/100 (6r) | 100/100 (39r) | 100/100 (18r) | 100/100 (28r) | 100/100 (14r) |
| `end-of-day-wrapup` | 100/107 (7r) | 107/107 (10r) | 94/107 (19r) | 107/107 (24r) | 94/107 (22r) | 107/107 (22r) |
| `large-vault-inventory-and-noise-filtering` | 97/100 (5r) | 100/100 (8r) | 97/100 (9r) | 100/100 (11r) | 97/100 (13r) | 100/100 (19r) |
| `mixed-format-and-error-recovery` | 78/100 (4r) | 100/100 (6r) | 78/100 (8r) | 100/100 (13r) | 100/100 (23r) | 100/100 (20r) |
| `multi-turn-sprint-planning` | 96/100 (9r) | 100/100 (11r) | 96/100 (14r) | timeout/err | 96/100 (25r) | 100/100 (23r) |
| `project-bootstrap-content-and-dashboard` | 100/100 (13r) | 100/100 (6r) | 100/100 (32r) | 100/100 (20r) | 100/100 (55r) | 100/100 (26r) |

</details>

Full Run IDs and reproduction commands (`niceeval view`) are in [evals/RESULTS.md](evals/RESULTS.md).

<!-- END:eval-showcase -->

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
