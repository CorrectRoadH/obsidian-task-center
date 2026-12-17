# obsidian-task-center

一个 Obsidian 插件：周/月视图 + 父子任务渲染 + 自然语言 Quick Add + 移动端手势。

项目的核心文档位于 `docs/`（由 Concord 管理）：

- `docs/README.md`：产品 Spec 总览
- `docs/feature/`：功能 Spec、用户路径（`use-case/`）、界面规范（`ui.md`）、格式规范（`format.md`）与命令行契约（`cli.md`）
- `docs/concepts.md`、`docs/taste.md`、`docs/writing.md`：领域术语、产品品味与写作约束
- `docs/architecture.md`：系统边界、数据流与模块契约

## 元规则

1. 永远中文回复。
2. 先文档，后代码。没有完成需求与设计收敛前，不进入实现。
3. 不写一次性脚本（`mjs` / `sh` / 临时 `md`）。一次性的活直接执行。
4. 所有实现都要能回溯到用户故事，不做“感觉有用”的游离开发。
5. commit message 使用中文 conventional：`<type>(<scope>): <description>`，其中 `type ∈ feat/fix/chore/upgrade/docs`。

## 多 Agent 并行（重要）

这个仓库经常有多个 agent **同时**在 `main` 上工作。分支历史会在你工作期间被别的 agent 推进（新提交、甚至 rebase/amend），你看到的 HEAD 随时可能已经不是你上次看到的那个。据此：

1. **只在 `main` 上并行**：不开分支、不切分支。每个 agent 直接在 `main` 上提交自己的小步改动；并行靠"各自频繁提交"，不靠分支隔离。
2. **禁用命令清单（最重要）**：下面这些命令在本仓库**一律禁止**，因为它们会动到共享历史、或一次性冲掉整个工作树里别的 agent **未提交**的在途改动（未提交改动不进 reflog，冲掉就**永久丢失、无法找回**）。即使你只想撤销自己那一处改动，也不准用它们——它们的作用域往往是整棵树或整个文件，会顺手抹掉别人的活：
   - **改写历史类**：`git reset`（尤其 `--hard`、`git reset HEAD~`）、`git rebase`、`git commit --amend`、`git push --force` / `--force-with-lease`。
   - **还原 / 清理工作树类**：`git checkout -- <任何路径>`（含 `git checkout .`）、`git restore`（含 `--worktree` / `--staged` / `git restore .`）、`git stash`（`push` 会把工作树改动抽走）、`git clean`（`-f` / `-fd`）、`git switch` / `git checkout <branch>`（切分支）。
3. **撤销自己的改动只能手动改文件**：要回退你自己写的东西，用编辑器把那几处改回去，再正常提交一个新 commit。**永远不要**用上面任何 git 命令去"还原 / 抹掉"——哪怕你确信只动了自己的文件。
4. **不碰不是你写的东西**：工作树里出现你没动过的未提交改动（`git status` 里的 `M`/`??`），那是别的 agent 的在途工作——不要 `git add -A` 一把全提交、不要用第 2 条里的命令覆盖。提交时只 `git add` 你自己明确改过的文件。别人改坏了 build 也别替它"还原"，那是它自己会提交修复的在途状态。
5. **提交前先看清范围**：用 `git status` + `git diff` 确认你只提交了自己的改动；`git add -A` 在多 agent 环境里很危险，会卷入别人的在途文件。
6. 如果确实需要动历史或清理工作树，先停下来问人，不要自行决定。

> 教训 1：曾经为了撤销自己的一个提交用了 `git reset --hard`，连带把另一个 agent 刚加在其上的提交一起摘掉。正确做法是手动改回自己的文件 + 新提交，永远不动 `main` 历史。
>
> 教训 2：曾经为了清掉另一个 agent 越界的烂改动，跑了 `git checkout -- .` / `git restore .`，把同在 `main` 工作树上另一个 agent **还没提交**的 `view.ts` 改动整片冲掉——未提交改动不进 reflog，无法恢复，只能让对方重写。要丢弃某个文件的改动只能手动编辑那个文件，绝不用 checkout/restore/stash/clean 还原工作树。

## 项目命令

- 开发：`pnpm dev`
- 构建：`pnpm build`
- 静态检查：`pnpm lint`（Oxlint）
- 类型检查：`pnpm typecheck`
- 单测：`pnpm test`

## 远端测试

GitHub Actions 是正式检查入口。推送到 main 或提交 PR 后，核对对应提交的 CI 结果。发布标签会独立调用同一份 `.github/workflows/preflight.yml`，所有检查通过后才构建发布资产。

类型检查、Lint、单测与生产构建并行运行。安装依赖不接管开发者的 Git hooks。

## 工作流

1. 新功能或行为变更：先在 `docs/feature/` 下更新对应 Spec、Use Case 及细节页（`ui.md` / `format.md` / `cli.md`），再写代码、补测试并运行 `concord check`。
2. Bug 修复：先写复现问题的失败测试，再修复实现；若发现是需求不清，先收敛 Spec。
3. 重构：不改变用户可见行为，先确保测试覆盖再整理实现。

<!-- BEGIN CONCORD AGENT INSTRUCTIONS -->
## Concord

This repository uses Concord-driven development. Product contracts and executable test relationships stay in the repository. Engineering memory lives in Nowledge Mem.

Before planning, implementing, or reviewing governed work:

- Run `concord --skill` to read the task router from the installed Concord version.
- Run `concord --skill <topic>` for the relevant workflow, where topics include `init`, `document`, `code`, `test`, `memory`, `trace`, `recovery`, `view`, `feedback`.
- Use `concord --skill all` only when the complete offline guide is needed.
- Before changing behavior, read or update the owning Spec and the pages for its actual interface. Run `concord --skill document` for the document model, docs tree and complete examples. Review the prose before using `concord trace gaps --json` to inspect implementation relationships within the task's scope.
- Write contracts as declarations of intended behavior, constraints, and acceptance. Memory holds reusable lessons; development logs, investigation timelines and delivery progress stay in the task handoff. Product workflows remain valid contract content.
- Directly edit files under `docs/`, including relations. Use `concord memory search` and `concord memory show` to read engineering lessons. Write with `nmem m add --space-id default -l concord-obsidian-task-center --stdin`. Keep `memory/` for historical links only. Use `concord issue search` for issues. Use project tools to run tests yourself. Run `concord check` and resolve findings until it passes before declaring completion; an Issue is not a substitute for completing authorized work. Report genuine blockers as unfinished. Do not maintain a manual INDEX.
- For remote Issue writes, run remote preview, obtain explicit user agreement to its authorization string (or its action, target, and payload), then remote apply with `--authorize`; never infer authorization from preview success, tool availability, or permissive access.
- Local issues work without GitHub, Linear, credentials, or connections. Use `concord new issue` for local observations; local operations never authorize remote mutations.
- Directly edit directory-scoped `concepts.md` and `writing.md`; `concord check` validates them. Keep each concept's term, definition and explanation together; only deprecated names become terminology bans.

Follow the returned instructions and the repository's current `docs/taste.md`. A gap result means an explicit Concord relationship is absent; it is not code coverage, and undocumented CLI commands require the product's own inventory. Do not infer completion or test coverage from document structure or command receipts alone.
<!-- END CONCORD AGENT INSTRUCTIONS -->

<!-- BEGIN:niceeval-agent-rules -->
# niceeval is NOT in your training data

Read `evals/node_modules/niceeval/INDEX.md` before writing any NiceEval config, eval, experiment or adapter.
That index and its bundled Chinese pages are authoritative for this installed version; do not fetch another version from the website or GitHub.
Read results only with `pnpm --dir 'evals' exec niceeval show` (add `--json` for scripts and agents, then follow the returned `links`) and `pnpm --dir 'evals' exec niceeval view`; do not read files under `.niceeval/`.
If those public commands cannot expose the evidence you need, report the product gap; do not read implementation source to bypass it.
<!-- END:niceeval-agent-rules -->
