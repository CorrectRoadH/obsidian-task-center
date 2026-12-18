<div align="center">

# Obsidian Task Center

**把 Obsidian 里的纯 Markdown 任务变成可视化看板、移动端工作台与 AI Agent 命令行——零数据锁定。**

[简体中文](README.zh-CN.md) · [English](README.md) · [安装](#安装) · [AI 命令行](#给-ai-agent-用的命令行) · [AI 实测基准](#ai-agent-实测基准)

<!-- BEGIN:eval-badges -->

[![Obsidian](https://img.shields.io/static/v1?label=Obsidian&message=1.12.2%2B&color=7c3aed&style=flat-square&labelColor=1e293b&logo=obsidian&logoColor=white)](https://obsidian.md/plugins?id=task-center) [![Release](https://img.shields.io/static/v1?label=Release&message=v2.4.0&color=6c4ee0&style=flat-square&labelColor=1e293b)](https://github.com/CorrectRoadH/obsidian-task-center/releases) [![Platform](https://img.shields.io/static/v1?label=Platform&message=Desktop+%C2%B7+Mobile&color=0f766e&style=flat-square&labelColor=1e293b)](https://obsidian.md/plugins?id=task-center) [![License](https://img.shields.io/static/v1?label=License&message=MIT&color=334155&style=flat-square&labelColor=1e293b)](LICENSE)

[![With Skill](https://img.shields.io/static/v1?label=With+Skill&message=93.8%25+%E2%86%92+100.0%25&color=16a34a&style=flat-square&labelColor=1e293b)](#ai-agent-实测基准) [![Skill Efficiency](https://img.shields.io/static/v1?label=Skill+Efficiency&message=up+to+-35%25+reqs+%C2%B7+-55%25+tokens&color=2563eb&style=flat-square&labelColor=1e293b)](#ai-agent-实测基准) [![Version Gain](https://img.shields.io/static/v1?label=v1.11+%E2%86%92+v2.4&message=%2B39+pts+%28100.0%25%29&color=0891b2&style=flat-square&labelColor=1e293b)](#ai-agent-实测基准) [![Evaluated with NiceEval](https://img.shields.io/static/v1?label=Evaluated+with&message=NiceEval&color=6366f1&style=flat-square&labelColor=1e293b)](https://niceeval.com)

<!-- END:eval-badges -->

<br />

<a href="https://obsidian.md/plugins?id=task-center"><img src="assets/install-button.svg" alt="在 Obsidian 中安装" height="48"></a>

</div>

在 Obsidian 里随手写 `- [ ]` 任务很简单；真正难的是，怎么把散落在日记、会议纪要和项目笔记里的待办收拢起来，按天/周/月排期、拆解子任务、复盘耗时，同时不用搬家到另一个待办 App。

**Task Center 把你仓库里的纯 Markdown 任务变成一个可规划的看板、顺手的移动端工作台和给 AI Agent 用的命令行——而每一条任务依然留在你写下它的那篇笔记里。**

```markdown
- [ ] 准备发布 #work ⏳ 2026-05-15 📅 2026-05-20 [estimate:: 90m]
    - [ ] 写发布说明 [estimate:: 30m]
- [x] 修完回归问题 ✅ 2026-04-28 [actual:: 45m]
```

![周视图拖拽演示](screenshots/week-drag.gif)

![月视图拖拽演示](screenshots/month-drag.gif)

## 为什么选 Task Center

### 1. 纯 Markdown，零锁定
任务不迁进私有数据库，也不发明新格式。Task Center 同时读取 [Obsidian Tasks](https://github.com/obsidian-tasks-group/obsidian-tasks) 的 emoji 写法和 [Dataview](https://github.com/blacksmithgu/obsidian-dataview) 的行内字段，按你偏好的风味写回，并字节级保留你不属于本插件管理的标签、行内字段、双链和块引用。卸载插件后，你的笔记一字不变。

### 2. 不只是查出来看看，而是直接排期、拆解和复盘
查询代码块只能“列出任务”，Task Center 让你在看板上直接行动：
- **可视化排期**：把未排期任务直接拖进周历或月历的某一天；拖进放弃区标记放弃（保留记录，不删原文）。
- **父子任务树**：父任务和子任务聚在同一张卡上。子任务没写排期时自动继承父任务排期；写了不同日期时自动在对应日期单独成卡。桌面端把一张卡拖到另一张卡上即可嵌套，跨文件同样支持。
- **校准估时**：用 `[estimate:: 90m]` 和 `[actual:: 75m]` 记录计划与实际耗时，直接在区域头或复盘命令里看到实际/估时比例。

### 3. 不强加方法论，视图按你的习惯组合
插件不硬塞 GTD、固定看板列或特定四象限。每个 Tab 都是一份可自由组合的“布局 + 区域过滤”配置（支持列表 `list`、网格 `grid`、周历 `week`、月历 `month` 和放弃区 `drop`）：
- 开箱自带**今日、本周、本月、TODO、未排期、已完成、已放弃**等视图，并提供**收件箱、今天、计划、随时、未来、已完成**工作流入口。
- 无论是 2×2 四象限、工作/个人双栏，还是个人周复盘面板，都可以用图形界面直接搭出来，也对应同一份可校验、可复用的 Query DSL。

### 4. 桌面分栏、手机触屏与 AI Agent 一套数据打通
- **桌面分栏自适应**：宽屏铺开完整看板，并可把任务详情固定在右侧连续查看；拉窄到侧边分栏时自动切换紧凑排版，同时保留鼠标、拖拽和快捷键。
- **手机端原生触屏体验**：单击打开任务详情面板、左滑完成、右滑放弃、长按弹操作菜单，改期与设父任务全部用点选面板完成，不拿桌面小按钮硬凑。
- **AI Agent 原生就绪**：不让 AI 直接盲改你的 Markdown 文件，而是把完整的查询、排期、完成、复盘和视图管理注册到 Obsidian 自带命令行，让 Claude Code 等 Agent 和你操作同一份任务数据。

## 留在 Obsidian 里的 OmniFocus / Things 3 / Todoist / 滴答清单替代方案

如果你在寻找一个本地优先、纯 Markdown 的 **OmniFocus、Things 3、Todoist、TickTick（滴答清单）、Sunsama 或 Akiflow 的 Obsidian 替代方案（Alternative）**，Task Center 把这些成熟任务管理工具最顺手的工作流直接带进你的 Obsidian 仓库——无需离开 Markdown，也不把数据锁进私有数据库：

| 参考灵感 | 在 Task Center 里你会感到熟悉的能力 |
| --- | --- |
| **Things 3** | 克制清爽的工作流分组（**收件箱、今天、计划、随时、未来、已完成**）、易扫读的任务卡片与流畅的快速新建 |
| **OmniFocus** | 多层**父子任务树**、子任务日期继承、沿父级路径导航，以及类似 **Perspectives（透视）** 的自定义保存视图 |
| **Sunsama / Akiflow / 滴答清单（TickTick）** | 从未排期托盘直接拖进**周历 / 月历可视化排期**，配合估时与实际耗时复盘工作量 |
| **Todoist** | 一行中英文**自然语言快速新建**（`明天`、`周六`、`下周`、`tomorrow`）与灵活的标签布尔筛选表达式 |
| **Obsidian Tasks & Dataview** | 100% 兼容原生纯 Markdown 任务语法——不建数据库、零锁定，并补齐了 AI Agent 原生命令行 |

## 安装

<a href="https://obsidian.md/plugins?id=task-center"><img src="assets/install-button.svg" alt="在 Obsidian 中安装" height="52"></a>

或在 **设置 → 第三方插件 → 浏览** 中搜索 **Task Center**。

还需要两步准备：

1. 安装并启用 [Obsidian Tasks](https://github.com/obsidian-tasks-group/obsidian-tasks) 或 [Dataview](https://github.com/blacksmithgu/obsidian-dataview) 其中之一。Task Center 使用它们的任务语法。
2. 启用 Obsidian 内置的 **日记（Daily Notes）** 核心插件，并设置**新文件存放位置**。Quick Add 新建的任务会写入今天的日记。

## 快速开始

1. 照常在任意笔记里写任务：

   ```markdown
   - [ ] 看一下 PR #work ⏳ 2026-05-15 [estimate:: 30m]
   - [ ] 续签护照 📅 2026-05-30
   ```

2. 点击左侧边栏的看板图标，或在命令面板运行 **Task Center: 打开任务看板**。
3. 在看板点 `+`，或运行 **Task Center: 快速新建任务**：

   ```text
   处理发布清单 #work 周六 [estimate:: 45m]
   Review beta feedback #work tomorrow
   ```

   Quick Add 支持中英文自然语言日期（`今天`、`明天`、`周六`、`下周`、`today`、`tomorrow`、`Saturday`、`next week`），会在写入前转成标准日期（`2026-05-16`）。输入关键词可直接点选打开已有任务，按回车新建任务。

**日常操作：**
- **桌面端**：拖拽改期、嵌套或放弃；单击卡片打开详情（宽屏可固定在右侧）并进入源 Markdown 编辑层；`Ctrl+1~9` 切换 Tab，`/` 搜索，`Ctrl/Cmd+Z` 撤销最近的看板写入。
- **移动端**：单击打开详情，长按弹出操作菜单，左滑完成，右滑放弃。
- **快捷键**：在 **设置 → 快捷键** 中搜索 “Task Center” 自行绑定。

## 任务写法

两种常见写法都能直接读取：

```markdown
- [ ] Tasks 的 emoji 写法 ⏳ 2026-05-15 📅 2026-05-20 ➕ 2026-05-01
- [ ] Dataview 的写法 [scheduled:: 2026-05-15] [due:: 2026-05-20] [created:: 2026-05-01]
```

| 含义 | Tasks emoji | Dataview |
| --- | --- | --- |
| 排期（打算哪天做） | `⏳` | `[scheduled::]` |
| 截止（最晚完成日期） | `📅` | `[due::]` |
| 创建于 | `➕` | `[created::]` |
| 完成于 | `✅` | `[completion::]` |
| 放弃于 | `❌` | `[cancelled::]` |

写入时使用哪一种，在 **设置 → Task Center → 任务格式风味** 中选择。拖拽改期、日期选择、Quick Add 和 CLI 写入都会遵循该设置。同一行同一字段两种写法并存时，以 emoji 为准。

估时和实际耗时使用标准行内字段：

```markdown
[estimate:: 90m] [estimate:: 1h30m] [actual:: 75m]
```

插件不管理的标签、行内字段、双链和块引用都会原样保留。

## 给 AI Agent 用的命令行

Task Center 将命令注册到 Obsidian 内置命令行（仅桌面端，需要 Obsidian 1.12.2+ 并开启 CLI）。默认输出适合人类阅读和 `grep` 的纯文本，加 `format=json` 输出结构化数据。

```bash
obsidian task-center                                   # 查看全部命令与参数
obsidian task-center:today format=compact              # 今日安排
obsidian task-center:next limit=3                      # 推荐下一步任务
obsidian task-center:brief                             # 每日简报与可执行后续命令
obsidian task-center:review days=7                     # 当日 / 每周复盘
obsidian task-center:stats days=7                      # 估时与实际耗时准确度
```

### 常见 Agent 用法

**快速记下一件事：**
```bash
obsidian task-center:add text="检查发布清单" tag='#work' scheduled=明天 estimate=30m
```

**一天收尾（记耗时、标完成、顺延未完成项并复盘）：**
```bash
obsidian task-center:actual ref=Tasks/Inbox.md:L42 minutes=45m
obsidian task-center:done ref=Tasks/Inbox.md:L42
obsidian task-center:schedule ref=Tasks/Inbox.md:L48 date=明天
obsidian task-center:review days=1
```

**事后补记已完成：**
```bash
obsidian task-center:add text="修复预发环境部署脚本" tag='#ops'
obsidian task-center:actual ref=Daily/2026-05-15.md:L12 minutes=40m
obsidian task-center:done ref=Daily/2026-05-15.md:L12 at=2026-05-15
```

### 为可靠自动化设计

- **稳定引用**：`Tasks/Inbox.md:L42` 指向当前行。执行 `obsidian task-center:identify ref=Tasks/Inbox.md:L42`（或在任务详情的“更多”里固定编号）可获得跨编辑、跨移动依然有效的 `uid:…` 引用；遇到重复编号会拒绝写入而不猜测。
- **幂等与重试键**：对已完成任务重复执行 `done` 返回 `unchanged`；新建时传入 `key=review-01` 可在同一插件实例内安全重试。
- **乐观并发保护**：从 `show format=json` 读取 `version`，在累加耗时（`actual minutes=+15m`）时传入 `if-version=…`，防止重复或错位写入。
- **跨文件移动恢复**：跨文件移动意外中断后，可运行**恢复中断的移动**核对两端笔记，状态一致时安全撤回副本，冲突时给出明确提示。

安装配套的 AI Skill，让 Claude Code 等 Agent 直接掌握完整命令约定：

```bash
npx skills add CorrectRoadH/obsidian-task-center
```

<!-- BEGIN:eval-showcase -->

### AI Agent 实测基准

基于 [NiceEval](https://niceeval.com) 在 **100+ 笔记、200+ 任务** 的真实规模 Obsidian Vault 上运行 **10 道多步综合评测题**（Codex CLI），所有对照均固定同一套 Vault、判分细则与 Harness：

#### 配套 Skill 收益对照（无 Skill 基线 vs 挂载 Skill）

| 模型（Codex CLI） | 无 Skill 基线 | 挂载 Skill | 请求数（基线 → Skill） | Token 消耗（基线 → Skill） |
| --- | --- | --- | --- | --- |
| GPT-6.3 Astra | 949/1010 (94.0%) | **1006/1010 (99.6%)** | 84 → 75 (-11%) | 414k → 408k (-2%) |
| DeepSeek V4.1 Flash | 947/1010 (93.8%) | **910/910† (100.0%)** | 234 → 151 (-35%) | 1.18M → 529k (-55%) |
| Muse Ember 1.1 | 969/1010 (95.9%) | **1010/1010 (100.0%)** | 265 → 217 (-18%) | 723k → 519k (-28%) |

> † 其中 1 题（`multi-turn-sprint-planning`）触发 600s 超时；其余 9 题完成项全部满分。

**挂载 Skill 带来的关键变化：**
- **不再绕过 CLI 盲改 Markdown**：基线模型普遍手改文件导致 Dataview 风味失效（`78/100`）、漏写持久 `tc-id`（`90/103`）或跳过 `if-version` 乐观锁（`92/100`）；挂载 Skill 后完成项全部拿满 **100%**。
- **复杂查询 DSL 与项目建项请求数最多降 64%**：多区域视图配置题 DeepSeek `39 → 14`、Astra `13 → 5`；项目初始化题 Muse `55 → 26`。
- **总 Token 消耗最高降 55%**：DeepSeek V4.1 Flash `1.18M → 529k`，Muse Ember 1.1 `723k → 519k`。

#### 插件 CLI 与 Skill 跨版本演进（`v1.11.0 → v2.4.0`）

固定模型（`gpt-6.3-astra`）与 Codex CLI Harness，仅切换对应 Git Tag 构建的 `obsidian-task-center` 插件与配套 Skill：

| 版本 | 得分 | 增量 | 请求数 | Token 消耗 | 关键演进 |
| --- | --- | --- | --- | --- | --- |
| `v1.11.0` | 971/1010 (96.1%) | — | 77 | 418k | CLI 2.0 改版前基线（无 `today` / `overdue` / `all` / `status=open`） |
| `v2.0.0` | 971/1010 (96.1%) | 0 | 79 | 431k | 统一任务范围、状态筛选与 `abandon`，同步更新 Skill |
| `v2.3.0` | 999/1010 (98.9%) | **+28** | 83 | 441k | 支持 `identify` 持久 `uid`、`if-version` 乐观锁、`key` 与 `effectiveStatus` |
| `v2.4.0` | **1010/1010 (100.0%)** | **+11** | **71** | **393k** | 修复跨普通列表父子任务引用与终态继承（2.3.1+） |

<details>
<summary>展开查看 10 道评测题逐题得分与请求数明细</summary>

**跨版本逐题明细（得分 · 请求数）**

| 评测题 | `v1.11.0` | `v2.0.0` | `v2.3.0` | `v2.4.0` |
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

**有/无 Skill 逐题明细（得分 · 请求数）**

| 评测题 | GPT-6.3 Astra Base | GPT-6.3 Astra Skill | DeepSeek V4.1 Flash Base | DeepSeek V4.1 Flash Skill | Muse Ember 1.1 Base | Muse Ember 1.1 Skill |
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

完整 Run ID 与本地复现命令（`niceeval view`）见 [evals/RESULTS.md](evals/RESULTS.md)。

<!-- END:eval-showcase -->

<details>
<summary>CLI 2.0 迁移说明</summary>

所有列表格式默认仅返回前 20 条可执行任务；全量导出请显式加 `all`。`status=open` 包含进行中任务，`status=todo` 仅匹配未勾选的 `[ ]` 任务。`overdue` 包含已错过的排期，仅查截止日期请用 `past-deadline`，放弃任务请用 `abandon`。

</details>

## 设置

| 设置 | 默认值 | 作用 |
| --- | --- | --- |
| 默认 Query Tab | 跟随第一个可见 Tab | 打开看板时优先显示的视图 |
| 一周从哪天开始 | 周一 | 周历列顺序以及“本周”的计算范围 |
| 启动时打开看板 | 关闭 | Obsidian 启动时是否自动打开看板 |
| 自动打创建日期 | 开启 | 新建任务时是否写入创建日期 |
| 任务格式风味 | Tasks emoji | 写入时使用 Tasks emoji 还是 Dataview 行内字段 |
| 使用触屏操作 | 关闭 | 启用触屏操作与底部面板（看板排版仍随分栏宽度自适应） |

## 许可证

MIT
