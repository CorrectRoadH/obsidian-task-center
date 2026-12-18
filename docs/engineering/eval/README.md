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

## 实验分组

`experiments/` 按三项独立研究分目录组织，可按目录直接批量运行或对比（允许交叉配置在不同研究目录下各自独立声明）：

### 1. 有 Skill vs 无 Skill 对照（`experiments/skill-ab/`）

按「同一模型无 skill 基线 vs 挂载当前工作区 `skills/obsidian-task-center`」成对配置：

- `skill-ab/codex-astra-baseline` / `skill-ab/codex-astra-with-skill`：`gpt-6.3-astra`（`CODEX_API_KEY` + `CODEX_BASE_URL`）
- `skill-ab/codex-luna-baseline` / `skill-ab/codex-luna-with-skill`：`gpt-6-luna`（`CODEX_API_KEY` + `CODEX_BASE_URL`）
- `skill-ab/codex-deepseek-baseline` / `skill-ab/codex-deepseek-with-skill`：优先 `MAGPIE_API_KEY` + `https://magpie.350124.xyz/v1`（`group/deepseek-v4-1-flash`），未配置时自动回退 `OPENCODE_API_KEY`（`deepseek-v4.1-flash`）
- `skill-ab/codex-muse-baseline` / `skill-ab/codex-muse-with-skill`：优先 `MAGPIE_API_KEY`（`group/muse-ember-1.1`），未配置时回退 `OPENCODE_API_KEY`（`muse-ember-1.1`）
- `skill-ab/codex-swe21-baseline` / `skill-ab/codex-swe21-with-skill`：经 `MAGPIE_API_KEY` + `https://magpie.350124.xyz/v1`（默认 `devin/swe-2-1`，可用 `MAGPIE_SWE_MODEL` 覆盖）

### 2. 不同模型挂载 Skill 横向对比（`experiments/models-with-skill/`）

固定挂载当前工作区 `skills/obsidian-task-center` 与同一套 Codex CLI 沙箱，横向对比不同模型表现：

- `models-with-skill/codex-astra`（`gpt-6.3-astra`）
- `models-with-skill/codex-luna`（`gpt-6-luna`）
- `models-with-skill/codex-deepseek`（`deepseek-v4.1-flash`）
- `models-with-skill/codex-muse`（`muse-ember-1.1`）
- `models-with-skill/codex-swe21`（`devin/swe-2-1`）

### 3. 同模型同 Harness 不同插件版本纵向对比（`experiments/versions/`）

固定模型为 `gpt-6.3-astra`、固定 Harness 为 Codex CLI `0.178.0`，按 Git 发布标签构建各版本对应的真实 `obsidian` CLI shim 与同版本 `skills/obsidian-task-center`，用于衡量插件自身 CLI、解析器与配套 Skill 演进对 Agent 任务完成度与效率的影响：

| 实验 ID | 发布标签 | 演进节点 |
| --- | --- | --- |
| `versions/v1.11.0` | `1.11.0` | CLI 2.0 统一改版前基线（尚未加入每日快捷查询、分页提示、范围/状态统一） |
| `versions/v2.0.0` | `2.0.0` | 统一任务范围、简报分组与状态筛选，移除旧 `drop` 命令并更新 Skill |
| `versions/v2.3.0` | `2.3.0` | 区分原始与有效状态并按任务格式偏好展示日期、列表 DSL 按完成/放弃日分组 |
| `versions/v2.4.0` | `2.4.0` | 修复跨普通列表父子任务引用与终态继承（2.3.1）后的当前稳定发布版 |

历史版本构建产物由 `pnpm run eval:build-shim` 从对应 Git 标签导出到 `evals/_shim/dist/versions/<tag>/`（已被 `.gitignore` 排除，不入库）。

## 运行与验证

- 构建当前工作区及历史发布版离线 CLI shim 与 Skill 快照：`pnpm run eval:build-shim && pnpm run eval:test-shim`
- 预览各研究组执行计划（不消耗模型费用）：
  - `pnpm run eval:exp:dry skill-ab`
  - `pnpm run eval:exp:dry models-with-skill`
  - `pnpm run eval:exp:dry versions`
- 同步评测成绩单与 README Badges（通过 NiceEval SDK 读取 `.niceeval`）：`pnpm run eval:sync-showcase`（更新 `README.md`、`README.zh-CN.md` 与 `evals/RESULTS.md`）
- 查看历史结果：`pnpm exec niceeval show` 或 `pnpm exec niceeval view`
