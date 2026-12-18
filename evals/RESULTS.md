# Agent 评测成绩单

本页由 `pnpm run eval:sync-showcase` 通过 `niceeval/inspection/host` 从项目 Record 自动生成，记录最新完整 10 题大库评测结果。

## 一、有 Skill vs 无 Skill 对照（Codex CLI）

| 模型 | 无 Skill 基线 | 挂载 Skill | 请求数（基线 → Skill） | Token 消耗（基线 → Skill） | Run IDs |
| --- | --- | --- | --- | --- | --- |
| GPT-6.3 Astra | 949/1010 (94.0%) | **1006/1010 (99.6%)** | 84 → 75 (-11%) | 414k → 408k (-2%) | `09de2ae4` / `f04031a3` |
| DeepSeek V4.1 Flash | 947/1010 (93.8%) | **910/910† (100.0%)** | 234 → 151 (-35%) | 1.18M → 529k (-55%) | `c52c77f0` / `be46ba96` |
| Muse Ember 1.1 | 969/1010 (95.9%) | **1010/1010 (100.0%)** | 265 → 217 (-18%) | 723k → 519k (-28%) | `88842e74` / `8e6d0106` |

### 逐题对比明细（得分 · 请求数）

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

## 二、同模型同 Harness 不同插件版本演进（`gpt-6.3-astra` · Codex CLI）

| 版本 | 得分 | 请求数 | Token 消耗 | Run ID | 关键演进 |
| --- | --- | --- | --- | --- | --- |
| `v1.11.0` | **971/1010 (96.1%)** | 77 | 418k | `77f01c99` | CLI 2.0 改版前基线（无 `today` / `overdue` / `all` / `status=open`） |
| `v2.0.0` | **971/1010 (96.1%)** | 79 | 431k | `680edda1` | 统一任务范围、状态筛选与 `abandon`，同步更新 Skill |
| `v2.3.0` | **999/1010 (98.9%)** | 83 | 441k | `61889755` | 支持 `identify` 持久 `uid`、`if-version` 乐观锁、`key` 与 `effectiveStatus` |
| `v2.4.0` | **1010/1010 (100.0%)** | 71 | 393k | `411c7cb3` | 修复跨普通列表父子任务引用与终态继承（2.3.1+） |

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

## 三、本地查看与复现

```bash
pnpm run eval:build-shim && pnpm run eval:test-shim
pnpm run eval:exp:skill-ab
pnpm run eval:exp:versions
pnpm run eval:sync-showcase

pnpm exec niceeval view run:09de2ae4-c01c-4efd-a2d4-68eefc82a9b4 run:f04031a3-49a0-4aff-9873-e6aa61262c88 run:c52c77f0-b376-4022-aa06-25d93565c6b6 run:be46ba96-fb7d-4b3c-8ed1-ec5068cf9623 run:88842e74-cb24-4487-86f1-52d53a9c7269 run:8e6d0106-640e-4b7d-b877-2f1680ff685c run:77f01c99-7ca9-4883-9ce8-ebbfc8b9a6f5 run:680edda1-2b52-474c-a49a-1c5f3ed0d567 run:61889755-a32f-43da-9f60-786a18f97784 run:411c7cb3-f1c3-4ca4-af0b-195c225c48d7
```
