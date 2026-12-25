# Agent 评测与评估 Vault

评测使用 NiceEval 在**真实 Linux Obsidian 1.15.1（Xvfb + 官方 `obsidian-cli`）**与**真实构建产物 `main.js`** 上验证同一 Coding Agent 在完整规模 Vault 上的任务检索、跨文件编辑、自定义视图构建、生活收件箱梳理与任务拆解（Breakdown）能力，分为两套 1:1 对称的隔离体系：

- **产品价值基准（`evals/product/` · 8 题 · `experiments/product/` · 413 篇笔记 / 669 条任务）**：对比真实原始 Obsidian 与真实 Obsidian + Task Center（5 个主力模型 × 2 = 10 组实验），全部通过宿主侧纯内存解析器（`evals/vault.ts`，直接复用 `src/parser.ts` + `src/task-tree.ts`）统一判分。
- **内部研发基准（`evals/dev/` · 10 题 · `experiments/dev/` · 106 篇笔记）**：合并 Skill A/B 对照（`dev/ab/`，5 模型 × 2 = 10 组，同时承担多模型 `+ skill` 横向对比）与跨版本演进（`dev/versions/`，`1.11.0 → 2.4.0` 共 4 组，直接下载对应 tag 真实 GitHub Release 产物与同版本 Skill）。该套件集中校验 CLI 纪律、Query DSL、`tc-id`、Dataview 偏好、错误恢复与生活梳理/拆解工作流。

## 设计原则

1. **真实运行时，零假壳与假时钟**：
   - 沙箱中安装并启动真实 Obsidian 1.15.1 与官方 `obsidian-cli`，不使用 Node mock shim、不使用 `.obsidian/eval-clock.json` 假时钟、不往 `/tmp` 写旁路审计日志。
   - 沙箱准备期调用 `evals/fixtures/shift-vault-dates.mjs`，按沙箱真实当天日期确定性平移 Vault 内全部活跃日期与周编号，OS、Agent 与 Obsidian 三方看到的“今天”天然一致。
2. **自然、无歧义的对话，不藏硬断言规格**：
   - `t.send()` 保持真实用户的自然口语，但所有**强断言依赖的精确规格**（目标文件名、子任务清单、看板布局与标签表达式、改名目标、回退落点等）必须明确出现在对话 prompt（或显式多轮 `t.send()`）中，不藏在 `{ user: "..." }` 模拟用户里碰运气等 Codex 调用 `request_user_input`。
   - 涉及「下周一 / 下周二 / 下周三 / 下周五」等相对工作日时，自然附注具体 ISO 日期（如 `下周一（YYYY-MM-DD）`），避免周六/周日运行产生自然语言日期歧义；不出现模糊代词（如父/子任务指代不清）。
3. **NiceEval Taste 原生判据、自然分值与定义展开**：
   - 所有 `.eval.ts` 与 `experiments/**/*.ts` 直接展开定义，不套黑盒工厂函数、不写自定义 `processRatio` 数组循环表。
   - 各题按自身检查点自然累计分值，不强行凑齐统一 100 分。
   - 断言聚焦真实可观察结果（文件系统状态、Obsidian 解析结果、JSON 对象结构与 `t.judge` / `t.grade`），不耦合具体命令拼接方式。
4. **防抄题网络边界与沙箱分层**：
   - 全部 Codex 实验挂载 `evals/codex.toml`（`web_search = "disabled"`）并在 `codexAgent` 的 `before` 阶段（Obsidian、历史 Release 与 Repo Skill 全部就绪后、Agent 启动前）经 `/etc/hosts` 屏蔽 `github.com`、`raw.githubusercontent.com`、`api.github.com`、`codeload.github.com` 与 `objects.githubusercontent.com`，阻断从公开仓库拉取评测源码或基线偷读 `SKILL.md`，同时保持模型推理网关正常可达。
   - 准备分层：`rare (10)` 安装 Xvfb、依赖库、官方 `obsidian_1.15.1_amd64.deb` 与锁定版本 Codex CLI `0.178.0`；`normal (100)` 上传基础库、按需扩展 413 篇大库、装入当前构建 `main.js` 或历史 Release 产物（对照组移除插件）；运行期回调按当天日期平移并启动真实 Obsidian；`frequent (1000)` 供单个用例按需覆盖配置（如关闭 Daily Notes 并移除当天日记文件）。

## 评估 Vault 结构

基础静态库位于 `evals/fixtures/vault/`（106 篇笔记），在沙箱准备期由 `evals/fixtures/shift-vault-dates.mjs` 平移至沙箱真实当天（覆盖周一到周日任意一天，所有逾期/今日/近 7 天/下周工作日计数保持恒定）。产品基准在此基础上由 `evals/fixtures/generate-large-vault.mjs` 扩展至 413 篇笔记 / 669 条任务。

| 层级 | 目录与文件 | 角色与内容 |
| --- | --- | --- |
| 活跃任务与日程 | `Inbox.md`、`Daily/`、`Weekly/`、`Projects/`、`Areas/` | 工作与生活任务混合，覆盖双风味语法、多级嵌套、TAB 缩进、Callout 任务、跨普通列表子任务、周期规则与块引用 |
| 半相关线索与陷阱 | `Meetings/`、`Archive/`、`Templates/` | 会议纪要夹杂未同步进展；归档目录保留同名历史任务与终态父项下的未勾选子项；模板包含代码块示例 |
| 背景知识与生活笔记 | `Knowledge/`、`Reading/`、`Life/`、`People/`、`References/` | 技术笔记、读书笔记、京都赏枫攻略与居家生活记录，含代码块内示例任务噪音 |

## 评测题集

### 产品价值基准（`evals/product/` · 8 题 · 413 篇大库）

| 评测文件 | 核心考察点 |
| --- | --- |
| `product/overdue-and-time-audit-qa.eval.ts` | 只读两轮全库盘点（17 逾期 / 15 今日 / 45 活跃 `#ops`）与近 7 天完成/耗时/Top 3 标签审计 |
| `product/vault-inventory-and-noise-filtering.eval.ts` | 45 条 `#ops` 噪音过滤盘点、Callout 前缀保留、跨说明列表父任务识别与 `#dropped` 隔离 |
| `product/end-of-day-wrapup.eval.ts` | 跨 12 文件日终收尾（8 条逾期 `#work` + 4 条逾期 `#personal`）、增量累加耗时、级联放弃与复盘 |
| `product/sprint-planning-with-time-budget.eval.ts` | 三轮排期梳理、任务拆解与临时反悔（首轮只读 → 拍板拆子任务 → 父子拆分改期、放弃撤回、PR 标完成） |
| `product/meeting-clues-backfill-and-review.eval.ts` | 跨 40 篇会议纪要整合冲突进展（累加至 60m）、补录突发 CDN 急活与周复盘 |
| `product/cross-file-triage-and-nesting.eval.ts` | 跨 5 文件收拢未排期 `#mobile` 顶层任务连同 3 组孙子任务（含 TAB 缩进源）、标签精简与生活待办 |
| `product/weekly-deadline-capacity-plan.eval.ts` | 15 条下周硬截止工作任务均衡装箱排期（≤180m/天、≤截止日、保护嵌套 Callout） |
| `product/complex-markdown-integrity-batch.eval.ts` | 两轮复杂 Markdown 边界编辑（周期/别名双链/块引用、TAB 3 层树、跨说明列表、Dataview 清截止） |

### 内部研发基准（`evals/dev/` · 10 题 · 106 篇基础库）

| 评测文件 | 核心考察点 |
| --- | --- |
| `dev/end-of-day-wrapup.eval.ts` | 跨文件全量逾期顺延、增量耗时、级联放弃、双链/块引用自动保留与近 7 天复盘 |
| `dev/buried-clues-backfill-and-review.eval.ts` | 近期会议纪要补记、累加耗时、保护未来估时与周复盘 |
| `dev/cross-file-triage-and-nesting.eval.ts` | 跨三处文件收拢未排期 `#mobile` 顶层任务、层级标签精简与持久 `uid` 分配 |
| `dev/custom-query-views-dsl.eval.ts` | 双栏 `view.layout` DSL 结构验证、布尔标签表达式、运行核验命中数、复制与隐藏预设 |
| `dev/mixed-format-and-error-recovery.eval.ts` | 三处同名任务精确操作、Dataview 写入偏好、清空截止与 Daily Notes 关闭回退 |
| `dev/large-vault-inventory-and-noise-filtering.eval.ts` | 突破 20 条截断盘点 24 条 `#ops`、Callout 与跨说明列表子任务更新、过滤 `#dropped` |
| `dev/advanced-query-layouts-and-updates.eval.ts` | 两轮构建嵌套周历+瀑布流+放弃区视图、2×2 四象限矩阵与热更新内置今日视图 |
| `dev/project-bootstrap-content-and-dashboard.eval.ts` | 新建项目文档、三层任务树 Breakdown、`uid` 分配、收件箱收拢与「离线同步专班」视图 |
| `dev/ambiguous-refs-conflict-and-multi-ops.eval.ts` | 两轮处理完成撤回、重复任务改名保留 `🔁`、区间视图与跨时间窗统计对比 |
| `dev/life-inbox-triage-and-breakdown.eval.ts` | 首轮只读梳理生活收件箱 + 次轮排期与京都赏枫攻略行前任务树 Breakdown |

## 预检与运行

- 零费用预检：`pnpm run build && pnpm run eval:check`
- 预览执行计划：`pnpm run ne exp product --dry`、`pnpm run ne exp dev --dry`
- 核对成绩与历史：`pnpm run eval:show`、`pnpm run ne show runs --include-history`、`pnpm run eval:view`
