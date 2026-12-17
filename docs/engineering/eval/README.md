# Agent 评测与评估 Vault

评测用于对比同一 Coding Agent 在挂载与不挂载 `skills/obsidian-task-center` 时，面对真实规模 Obsidian Vault 的任务检索、修改与抗干扰能力。

## 设计原则

1. **统一真实底座**：全部评测共用 `evals/fixtures/vault/` 静态 Markdown 库，可直接用 Obsidian 打开检查，避免每题临时拼凑几行文件。
2. **高噪音混合内容**：底座包含活跃任务、半相关长文档与陷阱，以及大量完全无关的知识与生活笔记，确保默认 20 条截断与检索噪音真实生效。
3. **自然语言提示**：提示词模拟真实用户口吻，不透露具体命令名、参数名、底层文件路径或隐藏陷阱，避免对照组靠提示词直接抄命令。
4. **零误伤验收**：除检查目标任务终态外，使用 NiceEval 的工作区改动范围断言校验无关目录与未涉及笔记未被修改。

## 评估 Vault 结构

底座固定时钟为 `2026-05-15`（周五，W20，`weekStartsOn: 1`），默认启用 Daily Notes（`Daily/YYYY-MM-DD.md`）与 Tasks emoji 写入风味。

| 层级 | 目录与文件 | 角色与内容 |
| --- | --- | --- |
| 活跃任务与日程 | `Inbox.md`、`Daily/`、`Weekly/`、`Projects/`、`Areas/` | 约 30 篇工作与生活笔记，包含 200 条以上跨月任务与 70 条以上可执行待办，覆盖双风味语法、多级嵌套、Callout 任务、跨普通列表子任务与块引用 |
| 半相关线索与陷阱 | `Meetings/`、`Archive/`、`Templates/` | 长会议纪要中夹杂少量未同步进展；归档目录保留同名历史任务与终态父项下的未勾选子项；模板包含空复选框与代码块示例 |
| 无关背景噪音 | `Knowledge/`、`Reading/`、`Life/`、`People/`、`References/` | 55 篇以上与任务操作无关的技术文档、读书笔记、生活记录、联系人与参考资料，并在技术文档代码块内放置示例任务行 |

## 沙箱挂载与场景覆盖

基础沙箱在 `.before()` 阶段通过声明式 `uploadDirectory` 一次性上传 `evals/fixtures/vault/`，并声明 `provides: ["eval-vault"]`。

个别用例需要改变插件配置时（例如关闭 Daily Notes 或将写入风味改为 `dataview`），在用例自身的 `sandboxLayer()` 中声明依赖 `eval-vault` 的 `writeText` 覆盖步骤。

所有准备步骤都在首次 `t.send()` 之前完成，因此 NiceEval 的改动追踪器只记录 Agent 在对话窗口内产生的真实变更。

## 评测题集

| 评测文件 | 核心考察点 |
| --- | --- |
| `end-of-day-wrapup.eval.ts` | 跨文件全量逾期顺延（突破 20 条默认截断）、耗时累加、级联放弃、保留历史日期与块引用、不误触终态继承子任务 |
| `buried-clues-backfill-and-review.eval.ts` | 从多篇 W20 长会议纪要筛选真实进展、事后补记与乐观锁累加耗时、结合统计撰写复盘且不改写未来估时 |
| `cross-file-triage-and-nesting.eval.ts` | 跨三处文件收拢未排期 `#mobile` 顶层任务、排除已排期与归档项、精准移除 `#work` 保留 `#work/mobile`、生成持久编号 |
| `custom-query-views-dsl.eval.ts` | 自然语言需求转为合法双栏 `view.layout` DSL、复杂标签布尔表达式、运行视图核对大库真实命中数、复制与隐藏预设 |
| `mixed-format-and-error-recovery.eval.ts` | 同名任务三方消歧（后端、数据分析、归档）、Dataview 写入偏好覆盖旧 emoji、清空截止日期、Daily Notes 关闭时回退建卡 |
| `multi-turn-sprint-planning.eval.ts` | 多轮对话第一轮严格零写入（工作区与命令双重校验）、第二轮按确认精确排期、拆分子任务与放弃项 |
| `large-vault-inventory-and-noise-filtering.eval.ts` | 大库全量 `#ops` 精确盘点（过滤代码块、归档与 `#dropped` 列表项）、更新 Callout 任务与跨普通列表子任务、批量排期与零误伤 |
| `advanced-query-layouts-and-updates.eval.ts` | 复杂嵌套布局（周历 + 瀑布流待排期托盘 + `drop` 放弃区）、2×2 四象限布尔标签表达式、热更新内置今日视图与指定 `anchor=` 投影 |
| `project-bootstrap-content-and-dashboard.eval.ts` | 新建带 frontmatter 与双链的项目文档、构建三层父子孙任务树、跨文件收拢收件箱任务、分配持久编号并建专属视图 |
| `ambiguous-refs-conflict-and-multi-ops.eval.ts` | 已完成任务撤回（清除完成日期）、重复规则任务改名保留 `🔁` 元数据、日期区间视图核验、跨时间窗统计对比与防重新建 |

## 多模型对照实验

`experiments/` 按「同一模型无 skill 基线 vs 挂载 `skills/obsidian-task-center`」成对配置：

- `codex-astra-baseline` / `codex-astra-with-skill`：`gpt-6.3-astra`（`CODEX_API_KEY` + `CODEX_BASE_URL`）
- `codex-gpt54mini-baseline` / `codex-gpt54mini-with-skill`：`gpt-5.4-mini`（`CODEX_API_KEY` + `CODEX_BASE_URL`）
- `codex-deepseek-baseline` / `codex-deepseek-with-skill`：优先 `MAGPIE_API_KEY` + `https://magpie.350124.xyz/v1`（`group/deepseek-v4-1-flash`），未配置时自动回退 `OPENCODE_API_KEY`（`deepseek-v4.1-flash`）
- `codex-muse-baseline` / `codex-muse-with-skill`：优先 `MAGPIE_API_KEY`（`group/muse-ember-1.1`），未配置时回退 `OPENCODE_API_KEY`（`muse-ember-1.1`）
- `codex-swe21-baseline` / `codex-swe21-with-skill`：经 `MAGPIE_API_KEY` + `https://magpie.350124.xyz/v1`（默认 `devin/swe-2-1`，可用 `MAGPIE_SWE_MODEL` 覆盖）

## 运行与验证

- 构建并测试离线 CLI shim：`pnpm run eval:build-shim && pnpm run eval:test-shim`
- 预览实验执行计划（不消耗模型费用）：`pnpm run eval:exp:dry codex-astra-with-skill`
- 查看历史结果：`pnpm exec niceeval show` 或 `pnpm exec niceeval view`
