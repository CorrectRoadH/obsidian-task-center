# Obsidian Task Center 评估指南

本目录使用 [NiceEval](https://niceeval.com) 对 `obsidian-task-center` 建立两套独立、可复现的端到端评估体系，全部运行在 **真实 Linux Obsidian 1.15.1（Xvfb + 官方 `obsidian-cli`）** 与 **真实构建产物 `main.js`** 之上：

1. **产品价值展示基准（Product Benchmark v2）**：`evals/product/*.eval.ts`（8 题）+ `experiments/product/`（`evals: ["product/"]`）
   - 回答「安装 Task Center 比原始 Obsidian 带来什么实际收益？」。
   - 同模型、同 **413 篇笔记 / 669 条任务**的重度 Vault（沙箱准备期按当天真实日期动态平移，零假时钟）、同自然口语工作流与宿主侧纯内存解析判分（直接复用 `src/parser.ts` + `src/task-tree.ts`），对比 **真实原始 Obsidian**（无插件）与 **真实 Obsidian + Task Center**（插件 + 配套 Skill）。
2. **内部研发基准（Development Benchmark）**：`evals/dev/*.eval.ts`（11 题）+ `experiments/{skill-ab,models-with-skill,versions}/`（`evals: ["dev/"]`）
   - 回答「CLI 契约、解析器、视图 DSL、生活梳理/拆解与 Skill 迭代是否持续进步或出现回归？」。
   - 覆盖 Skill A/B 对照、跨模型横向对比与四版本演进（`1.11.0 → 2.4.0`，直接下载各 tag 真实 GitHub Release 产物与同版本 Skill）。

核心共用模块：
- 沙箱与真实 Obsidian 启动：`evals/sandbox.ts`
- 宿主侧纯内存解析与相对日期：`evals/vault.ts`
- 静态 Vault 扩展与日期平移：`evals/fixtures/generate-large-vault.mjs`、`evals/fixtures/shift-vault-dates.mjs`（单测见 `test/vault-dates.test.mjs`）
- 阶段基准结果：[RESULTS.md](RESULTS.md) · 详细设计见 [docs/engineering/eval/README.md](../docs/engineering/eval/README.md)

## 零费用预检（每次改完先跑）

```sh
pnpm run build
pnpm run eval:check
pnpm exec niceeval exp product --dry
pnpm exec niceeval exp skill-ab --dry
pnpm exec niceeval exp versions --dry
```

上述命令不调用付费模型、不创建云沙箱，用于校验最新构建产物 `main.js`、TypeScript 类型（`tsconfig.evals.json`）、7 天跨周相对日期单测、NiceEval 结构与执行计划。

## 凭据准备（独立隔离，禁止多仓共用）

评估在云端 Instabox 沙箱中运行，所有实验统一经公网入口 `https://ai.778917.xyz/v1`（Cloudflare Access + Magpie 推理网关双重鉴权，由 NiceEval 原生读取 `CF_ACCESS_CLIENT_ID` / `CF_ACCESS_CLIENT_SECRET` 并脱敏）访问。

运行前在仓库根目录维护未提交的 `.env`：

| 变量 | 用途 |
| --- | --- |
| `CODEX_BASE_URL` | 公网 OpenAI 兼容网关地址，默认 `https://ai.778917.xyz/v1` |
| `CODEX_API_KEY` | 本项目独立的 Magpie Gateway Key |
| `CF_ACCESS_CLIENT_ID` | 本项目独立的 Cloudflare Access Service Token Client ID |
| `CF_ACCESS_CLIENT_SECRET` | 本项目独立的 Cloudflare Access Service Token Client Secret |
| `INSTABOX_API_KEY` | Instabox 沙箱凭据 |
| `JUDGE_BASE_URL` / `JUDGE_API_KEY` | 可选，覆盖裁判模型（`gpt-6.3-astra`）入口 |

## 常用运行与核对命令

```sh
# 运行产品价值展示基准（真实原始 Obsidian vs 真实 Obsidian + Task Center）
pnpm run eval:exp:product

# 运行内部研发基准（evals/dev/）
pnpm run eval:exp:skill-ab
pnpm run eval:exp:models
pnpm run eval:exp:versions

# 只跑指定题目验证改动
pnpm exec niceeval exp product/task-center-astra product/overdue-and-time-audit-qa
pnpm exec niceeval exp skill-ab/codex-astra-with-skill dev/life-inbox-triage-and-breakdown

# 核对成绩与历史
pnpm exec niceeval show
pnpm exec niceeval show runs --include-history
pnpm exec niceeval view
```
