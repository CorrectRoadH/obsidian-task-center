# Agent 评测成绩单

本页由 `pnpm run eval:sync-showcase` 通过 `niceeval/inspection/host` 从项目 Record 自动生成，分为**产品价值展示基准（Product Benchmark）**与**内部研发基准（Development Benchmark）**两套体系。

## 一、产品价值展示基准：原始 Obsidian vs Obsidian + Task Center

同模型、同 Codex CLI、同 100+ 篇笔记 / 200+ 条任务 Vault、同自然语言问题与 100% 纯结果导向判分（不要求调用任何插件命令或私有字段）。

| 模型 | 原始 Obsidian | Obsidian + Task Center | 满分题数 | 输出 Token（原始 → 插件） | 总耗时（原始 → 插件） | Run IDs |
| --- | --- | --- | --- | --- | --- | --- |
| GPT-6 Luna | 561/602 (93.2%) | **610/610 (100.0%)** | 4/6 → **6/6** | 26.4k → 20.5k (-22%) | 23.9m → 23.3m (-2%) | `9149e7d5` / `1b6734d2` |
| GPT-6.3 Astra | 610/610 (100.0%) | **610/610 (100.0%)** | 6/6 → **6/6** | 16.9k → 14.5k (-14%) | 13.7m → 12.5m (-9%) | `5fa1e709` / `976ed920` |

### 逐题对比明细（得分 · 输出 Token · 耗时）

| 场景 | GPT-6 Luna（原始） | GPT-6 Luna（Task Center） | GPT-6.3 Astra（原始） | GPT-6.3 Astra（Task Center） |
| --- | --- | --- | --- | --- |
| 跨文件任务收拢、嵌套与标签精简 | 69/100 · 2.3k out · 175s | 100/100 · 4.4k out · 313s | 100/100 · 1.9k out · 112s | 100/100 · 1.8k out · 108s |
| 日终收尾与跨文件逾期顺延（多轮） | 110/110 · 6.3k out · 339s | 110/110 · 4.8k out · 322s | 110/110 · 3.5k out · 162s | 110/110 · 2.6k out · 134s |
| 会议纪要线索补录与校准周复盘 | 82/92 · 7.8k out · 304s | 100/100 · 3.4k out · 210s | 100/100 · 4.0k out · 177s | 100/100 · 3.2k out · 164s |
| 逾期盘点与近 7 天耗时审计（只读） | 100/100 · 3.8k out · 185s | 100/100 · 2.1k out · 140s | 100/100 · 2.4k out · 113s | 100/100 · 1.8k out · 93s |
| 3 小时预算多轮排期与子任务拆解 | 100/100 · 4.2k out · 270s | 100/100 · 4.2k out · 247s | 100/100 · 3.8k out · 167s | 100/100 · 3.8k out · 160s |
| 大库 #ops 噪音过滤盘点与排期 | 100/100 · 2.0k out · 159s | 100/100 · 1.5k out · 167s | 100/100 · 1.2k out · 90s | 100/100 · 1.3k out · 89s |

## 二、内部研发基准：配套 Skill A/B 对照（严格同题配对）

两组均启用 Task Center CLI，仅对比是否挂载配套 Skill。如某题触发超时，则仅按两边共同完成的题目严格配对计算得分、请求数与 Token 消耗。

| 模型 | 配对题数 | 无 Skill 基线 | 挂载 Skill | 请求数（基线 → Skill） | Token 消耗（基线 → Skill） | Run IDs |
| --- | --- | --- | --- | --- | --- | --- |
| GPT-6.3 Astra | 10/10 | 949/1010 (94.0%) | **1006/1010 (99.6%)** | 84 → 75 (-11%) | 414.2k → 407.8k (-2%) | `09de2ae4` / `f04031a3` |
| Muse Ember 1.1 | 10/10 | 969/1010 (95.9%) | **1010/1010 (100.0%)** | 265 → 217 (-18%) | 723.2k → 519.0k (-28%) | `88842e74` / `8e6d0106` |
| DeepSeek V4.1 Flash | 9/10（1 超时） | 851/910 (93.5%) | **910/910† (100.0%)** | 220 → 151 (-31%) | 1.09M → 528.5k (-51%) | `c52c77f0` / `be46ba96` |

### Skill A/B 逐题明细（得分 · 请求数）

| 评测题 | GPT-6.3 Astra Base | GPT-6.3 Astra Skill | Muse Ember 1.1 Base | Muse Ember 1.1 Skill | DeepSeek V4.1 Flash Base | DeepSeek V4.1 Flash Skill |
| --- | --- | --- | --- | --- | --- | --- |
| `advanced-query-layouts-and-updates` | 100/100 (13r) | 100/100 (5r) | 100/100 (39r) | 100/100 (24r) | 100/100 (39r) | 100/100 (14r) |
| `ambiguous-refs-conflict-and-multi-ops` | 100/100 (10r) | 100/100 (7r) | 100/100 (24r) | 100/100 (20r) | 100/100 (27r) | 100/100 (15r) |
| `buried-clues-backfill-and-review` | 92/100 (8r) | 100/100 (10r) | 92/100 (15r) | 100/100 (26r) | 92/100 (21r) | 100/100 (21r) |
| `cross-file-triage-and-nesting` | 90/103 (5r) | 103/103 (6r) | 90/103 (21r) | 103/103 (23r) | 90/103 (26r) | 103/103 (15r) |
| `custom-query-views-dsl` | 96/100 (10r) | 96/100 (6r) | 100/100 (28r) | 100/100 (14r) | 100/100 (39r) | 100/100 (18r) |
| `end-of-day-wrapup` | 100/107 (7r) | 107/107 (10r) | 94/107 (22r) | 107/107 (22r) | 94/107 (19r) | 107/107 (24r) |
| `large-vault-inventory-and-noise-filtering` | 97/100 (5r) | 100/100 (8r) | 97/100 (13r) | 100/100 (19r) | 97/100 (9r) | 100/100 (11r) |
| `mixed-format-and-error-recovery` | 78/100 (4r) | 100/100 (6r) | 100/100 (23r) | 100/100 (20r) | 78/100 (8r) | 100/100 (13r) |
| `multi-turn-sprint-planning` | 96/100 (9r) | 100/100 (11r) | 96/100 (25r) | 100/100 (23r) | 96/100 (14r) | timeout/err |
| `project-bootstrap-content-and-dashboard` | 100/100 (13r) | 100/100 (6r) | 100/100 (55r) | 100/100 (26r) | 100/100 (32r) | 100/100 (20r) |

## 三、内部研发基准：插件 CLI 与 Skill 跨版本演进（`gpt-6.3-astra` · Codex CLI）

| 版本 | 得分 | 请求数 | Token 消耗 | Run ID | 关键演进 |
| --- | --- | --- | --- | --- | --- |
| `v1.11.0` | **971/1010 (96.1%)** | 77 | 417.9k | `77f01c99` | CLI 2.0 改版前基线（无 `today` / `overdue` / `all` / `status=open`） |
| `v2.0.0` | **971/1010 (96.1%)** | 79 | 431.3k | `680edda1` | 统一任务范围、状态筛选与 `abandon`，同步更新 Skill |
| `v2.3.0` | **999/1010 (98.9%)** | 83 | 440.7k | `61889755` | 支持 `identify` 持久 `uid`、`if-version` 乐观锁、`key` 与 `effectiveStatus` |
| `v2.4.0` | **1010/1010 (100.0%)** | 71 | 393.0k | `411c7cb3` | 修复跨普通列表父子任务引用与终态继承（2.3.1+） |

### 版本演进逐题明细（得分 · 请求数）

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

## 四、本地查看与复现

```bash
pnpm run eval:build-shim && pnpm run eval:test-shim
pnpm run eval:exp:product
pnpm run eval:exp:skill-ab
pnpm run eval:exp:versions
pnpm run eval:sync-showcase

pnpm exec niceeval view run:9149e7d5-6e26-42df-8996-c452348a8139 run:1b6734d2-f521-4a1b-b768-478e062248ac run:5fa1e709-2b4d-4a24-8d95-5ae71771298a run:976ed920-439d-4f82-b02d-4431bc03635e run:09de2ae4-c01c-4efd-a2d4-68eefc82a9b4 run:f04031a3-49a0-4aff-9873-e6aa61262c88 run:88842e74-cb24-4487-86f1-52d53a9c7269 run:8e6d0106-640e-4b7d-b877-2f1680ff685c run:c52c77f0-b376-4022-aa06-25d93565c6b6 run:be46ba96-fb7d-4b3c-8ed1-ec5068cf9623 run:77f01c99-7ca9-4883-9ce8-ebbfc8b9a6f5 run:680edda1-2b52-474c-a49a-1c5f3ed0d567 run:61889755-a32f-43da-9f60-786a18f97784 run:411c7cb3-f1c3-4ca4-af0b-195c225c48d7
```
