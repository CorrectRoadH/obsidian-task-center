# Agent 评测与评估 Vault

评测使用 NiceEval 验证同一 Coding Agent 在真实规模 Obsidian Vault 上的任务检索、跨文件编辑、自定义视图构建与抗干扰能力，分为两套隔离题组：

- **产品价值基准（`evals/product/` · 8 题 · 413 篇笔记 / 669 条任务）**：对比 Vanilla Obsidian 与 Obsidian + Task Center，全部通过宿主侧统一解析器判分（`evals/_lib/host-grader.ts`），不要求调用插件命令或私有字段。
- **内部研发基准（`evals/dev/` · 10 题 · 106 篇笔记）**：对比有无 Skill、不同模型与跨版本演进（`v1.11.0 → v2.4.0`），同时校验 CLI 纪律、Query DSL、`tc-id` 与 `if-version`。

## 设计原则

1. **简洁自然的提问与分轮**：每次 `t.send()` 控制在真实用户的一两句自然口语内，不把大量不相关需求堆成超长清单，不写「不要发交互选项弹窗」或剧透追问维度的防呆模板；需要澄清或后续调整时，交由 `{ user, maxReplies }` 或自然二轮/三轮追问完成。
2. **前置 `.gate()` + 连续过程分 + 原子清单评分**：
   - `.gate()` 仅用于硬前置条件（只读盘点零改动、多轮排期首轮只读零改动），避免因写复盘时顺手更新周报等次要误改把高分尝试整题归零。
   - 多任务批量验收与跨目录范围保护采用连续过程分（`evals/_lib/scoring.ts` 的 `processRatio`）或独立扣分，并把失败子项写入 `t.note(...)` 方便逐项定位。
   - 开放复盘质量与多问统计汇报采用 NiceEval 原生原子清单 `turn.grade([...])` / `t.grade(material, [...])`，替代容易误命中日期或序号的全局正则。
3. **沙箱输入边界与缓存分层**：
   - `test(t)` 内直接调用 `t.sandbox.runShell(...)` / `t.sandbox.runCommandOrThrow(...)`，不把 `t.sandbox` 当作值传给外部函数，保证 NiceEval 静态输入追踪可正常复用历史结果。
   - 沙箱 `before` 步骤严格按 `changeFrequency` 递增顺序排布（`rare`：Node + Codex CLI → `normal`：shim + 基础库 + 可选 413 篇大库扩展 → `frequent`：清理审计日志 / 移除插件），避免 `before-cache` 频率倒挂。
4. **实验身份固定**：所有实验通过 `evals/_lib/experiments.ts` 声明显式 `evals` 范围（`["product/"]` 或 `["dev/"]`）与固定模型 ID，统一经公网网关（`CODEX_BASE_URL` + `CODEX_API_KEY` + CF Access）运行，不在模块加载期按环境变量漂移身份。

## 评估 Vault 结构

基础静态库位于 `evals/fixtures/vault/`（106 篇笔记），固定时钟 `2026-05-15`（周五，W20，`weekStartsOn: 1`），默认启用 Daily Notes（`Daily/YYYY-MM-DD.md`）与 Tasks emoji 写入风味。产品基准在此基础上由 `evals/_lib/generate-large-vault.mjs` 确定性扩展至 413 篇笔记 / 669 条任务。

| 层级 | 目录与文件 | 角色与内容 |
| --- | --- | --- |
| 活跃任务与日程 | `Inbox.md`、`Daily/`、`Weekly/`、`Projects/`、`Areas/` | 活跃项目与日常任务，覆盖双风味语法、多级嵌套、TAB 缩进、Callout 任务、跨普通列表子任务、周期规则与块引用 |
| 半相关线索与陷阱 | `Meetings/`、`Archive/`、`Templates/` | 会议纪要中夹杂未同步进展；归档目录保留同名历史任务与终态父项下的未勾选子项；模板包含空复选框与代码块示例 |
| 无关背景噪音 | `Knowledge/`、`Reading/`、`Life/`、`People/`、`References/` | 大量与任务操作无关的技术文档、读书笔记、生活记录、联系人与参考资料，并在代码块内放置示例任务行 |

个别用例需要改变插件配置时（例如关闭 Daily Notes 或将写入风味改为 `dataview`），在用例自身的 `sandbox` 字段通过 `createVaultOverlay()` 声明覆盖步骤。所有准备步骤在首次 `t.send()` 前完成，NiceEval 改动追踪器只记录对话内的真实变更。

## 评测题集

### 产品价值基准（`evals/product/` · 8 题 · 413 篇大库）

| 评测文件 | 核心考察点 |
| --- | --- |
| `product/overdue-and-time-audit-qa.eval.ts` | 只读两轮全库盘点（17 逾期 / 15 今日 / 45 活跃 `#ops`）与近 7 天完成/耗时/Top 3 标签审计 |
| `product/vault-inventory-and-noise-filtering.eval.ts` | 45 条 `#ops` 噪音过滤盘点、Callout 前缀保留、跨说明列表父任务识别与 `#dropped` 隔离 |
| `product/end-of-day-wrapup.eval.ts` | 跨 12 文件日终收尾（8 条逾期 `#work` + 4 条 `#personal`）、增量累加耗时、级联放弃与复盘 |
| `product/sprint-planning-with-time-budget.eval.ts` | 三轮排期与临时反悔（首轮只读 → 拍板拆子任务 → 父子拆分改期、放弃撤回、PR 标完成） |
| `product/meeting-clues-backfill-and-review.eval.ts` | 跨 40 篇会议纪要整合下午+傍晚冲突进展（累加至 60m）、补录突发 CDN 急活与周复盘 |
| `product/cross-file-triage-and-nesting.eval.ts` | 跨 5 文件收拢未排期 `#mobile` 顶层任务连同 3 组孙子任务（含 TAB 缩进源）与标签精简 |
| `product/weekly-deadline-capacity-plan.eval.ts` | 15 条下周硬截止工作任务均衡装箱排期（≤180m/天、≤截止日、保护嵌套 Callout） |
| `product/complex-markdown-integrity-batch.eval.ts` | 两轮复杂 Markdown 边界编辑（周期/别名双链/块引用、TAB 3 层树、跨说明列表、Dataview 清截止） |

### 内部研发基准（`evals/dev/` · 10 题 · 106 篇基础库）

| 评测文件 | 核心考察点 |
| --- | --- |
| `dev/end-of-day-wrapup.eval.ts` | 跨文件全量逾期顺延、增量耗时、级联放弃、双链/块引用保留与近 7 天复盘 |
| `dev/buried-clues-backfill-and-review.eval.ts` | W20 会议纪要补记、`if-version` 乐观锁累加耗时、保护未来估时与周复盘 |
| `dev/cross-file-triage-and-nesting.eval.ts` | 跨三处文件收拢未排期 `#mobile` 顶层任务、层级标签精简与持久 `uid` 分配 |
| `dev/custom-query-views-dsl.eval.ts` | 双栏 `view.layout` DSL、布尔标签表达式、运行核验命中数、复制与隐藏预设 |
| `dev/mixed-format-and-error-recovery.eval.ts` | 三处同名任务消歧、Dataview 写入偏好、清空截止与 Daily Notes 关闭回退 |
| `dev/multi-turn-sprint-planning.eval.ts` | 首轮严格只读（工作区与写入命令双重校验）+ 次轮拍板排期、拆子任务与放弃 |
| `dev/large-vault-inventory-and-noise-filtering.eval.ts` | 突破 20 条截断盘点 24 条 `#ops`、Callout 与跨说明列表子任务更新、过滤 `#dropped` |
| `dev/advanced-query-layouts-and-updates.eval.ts` | 两轮构建嵌套周历+瀑布流+放弃区视图、2×2 四象限矩阵与热更新内置今日视图 |
| `dev/project-bootstrap-content-and-dashboard.eval.ts` | 新建项目文档、三层任务树、`uid` 分配、收件箱收拢与「离线同步专班」视图 |
| `dev/ambiguous-refs-conflict-and-multi-ops.eval.ts` | 两轮处理完成撤回、重复任务改名保留 `🔁`、五月后端区间视图与跨时间窗统计对比 |

## 实验分组

- `experiments/product/`（`evals: ["product/"]`）：原始 Obsidian vs Obsidian + Task Center（GPT-6.3 Astra、Gemini Helium、SWE-2.1、DeepSeek V4.1 Flash、GPT-6 Luna）。
- `experiments/skill-ab/`（`evals: ["dev/"]`）：同模型无 Skill 基线 vs 挂载 `skills/obsidian-task-center`（Astra、Gemini Helium、SWE-2.1、DeepSeek、Muse、Luna）。
- `experiments/models-with-skill/`（`evals: ["dev/"]`）：多模型挂载 Skill 横向对比（含 Gemini Helium 与 SWE-2.1）。
- `experiments/versions/`（`evals: ["dev/"]`）：`gpt-6.3-astra` 纵向对比 `v1.11.0`、`v2.0.0`、`v2.3.0`、`v2.4.0`（构建产物由 `pnpm run eval:build-shim` 从 Git 标签导出到 `evals/_shim/dist/versions/<tag>/`）。

## 预检、运行与历史核对

- 零费用预检：`pnpm run eval:build-shim && pnpm run eval:test-shim && pnpm run eval:check`
- 预览执行计划与缓存树：`pnpm exec niceeval exp product --dry`、`pnpm exec niceeval exp skill-ab --dry`、`pnpm exec niceeval exp versions --dry`
- 核对成绩与历史：`pnpm exec niceeval show`、`pnpm exec niceeval show runs --include-history`、`pnpm exec niceeval show run:<Run ID>`、`pnpm exec niceeval view`
- 同步成绩单与 SVG：`pnpm run eval:sync-showcase`（更新 `README.md`、`README.zh-CN.md` 与 `evals/RESULTS.md`）
