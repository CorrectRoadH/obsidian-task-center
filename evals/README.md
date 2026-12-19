# Obsidian Task Center 评估指南

本目录使用 [NiceEval](https://niceeval.com) 对 `obsidian-task-center` 建立**两套**独立隔离、可复现的端到端评估体系：

1. **产品价值展示基准（Product Benchmark v2）**：`evals/product/*.eval.ts`（8 题）+ `experiments/product/`（`evals: ["product/"]`）
   - 回答「作为普通用户，安装 Task Center 比原始 Obsidian 带来什么实际收益？」。
   - 同模型、同 **413 篇笔记 / 669 条任务**的重度 Vault（由 `evals/_lib/generate-large-vault.mjs` + `evals/_lib/vault-large.ts` 确定性扩展）、同简洁自然语言工作流与宿主侧统一解析判分（零插件偏置），对比 **Vanilla Obsidian**（仅文件读写、Shell 与原生 Obsidian CLI，`obsidian-vanilla.mjs`）与 **Obsidian + Task Center**（插件 CLI + 配套 Skill）。
2. **内部研发基准（Development Benchmark）**：`evals/dev/*.eval.ts`（10 题）+ `experiments/{skill-ab,models-with-skill,versions}/`（`evals: ["dev/"]`）
   - 回答「CLI 契约、解析器与 Skill 迭代是否持续进步或出现回归？」。
   - 使用 106 篇笔记的基础 Vault，覆盖 Skill A/B 对照、跨模型横向对比、四版本演进（`v1.11.0 → v2.4.0`）以及 Query DSL、`tc-id`、`if-version` 等插件内部机制验证。

核心共用模块：
- 沙箱与实验工厂：`evals/_lib/sandbox.ts`、`evals/_lib/vault-large.ts`、`evals/_lib/experiments.ts`
- 宿主侧判分与连续过程分：`evals/_lib/host-grader.ts`、`evals/_lib/vault.ts`、`evals/_lib/scoring.ts`、`evals/_lib/users.ts`
- 图表与 README 同步：`evals/_lib/sync-showcase.mts`（自动输出明暗自适应中英文 SVG 到 `assets/benchmarks/`）
- 阶段基准结果：[RESULTS.md](RESULTS.md) · 详细设计见 [docs/engineering/eval/README.md](../docs/engineering/eval/README.md)

## 零费用预检（每次改完先跑）

```sh
pnpm run eval:build-shim && pnpm run eval:test-shim
pnpm run eval:check
pnpm exec niceeval exp product --dry
pnpm exec niceeval exp skill-ab --dry
pnpm exec niceeval exp versions --dry
```

上述命令不调用付费模型、不创建云沙箱，用于校验 TypeScript 类型（`tsconfig.evals.json`）、shim 单测、NiceEval 结构与 `before-cache` 计划（确保无 `Cannot plan` 与 `before-cache` 频率倒挂警告）。

## 凭据准备（独立隔离，禁止多仓共用）

评估在云端 Instabox 沙箱中运行，沙箱无法访问 Tailnet 内网域名（`*.350124.xyz`），所有实验统一经公网入口 `https://ai.778917.xyz/v1`（Cloudflare Access + Magpie 推理网关双重鉴权，由 NiceEval 原生读取 `CF_ACCESS_CLIENT_ID` / `CF_ACCESS_CLIENT_SECRET` 并脱敏）访问，不在模块加载期按环境变量切换模型或端点。

运行前在仓库根目录维护未提交的 `.env`：

| 变量 | 用途 |
| --- | --- |
| `CODEX_BASE_URL` | 公网 OpenAI 兼容网关地址，默认 `https://ai.778917.xyz/v1` |
| `CODEX_API_KEY` | 本项目独立的 Magpie Gateway Key（带周花费上限与模型限制，不与其他评估仓共用） |
| `CF_ACCESS_CLIENT_ID` | 本项目独立的 Cloudflare Access Service Token Client ID |
| `CF_ACCESS_CLIENT_SECRET` | 本项目独立的 Cloudflare Access Service Token Client Secret |
| `INSTABOX_API_KEY` | Instabox 沙箱凭据 |
| `JUDGE_BASE_URL` / `JUDGE_API_KEY` | 可选，覆盖裁判模型（`gpt-6.3-astra`）入口；留空时复用 `CODEX_BASE_URL` + `CODEX_API_KEY` + CF Access 头 |

### 使用 `ai-key` 申请独立凭据

1. 申请独立的 Cloudflare Access Service Token（自动建策略并挂到 `ai.778917.xyz`）并写入 `.env`：

```sh
ai-key cf-access create obsidian-task-center-eval-ai --write-env .env
ai-key cf-access test --env .env
```

2. 申请本项目独立的 Magpie Gateway Key（带预算上限与精确模型权限）并写入 `.env`：

```sh
ai-key magpie create obsidian-task-center-eval \
  --cost-week 50 \
  --models codex/gpt-6.3-astra,codex/gpt-6-luna,group/deepseek-v4-1-flash,auto/muse-ember-1.1,devin/swe-2-1,google-vertex-global/gemini-helium \
  --alias gpt-6.3-astra=codex/gpt-6.3-astra \
  --alias gpt-6-luna=codex/gpt-6-luna \
  --alias deepseek-v4.1-flash=group/deepseek-v4-1-flash \
  --alias muse-ember-1.1=auto/muse-ember-1.1 \
  --write-env .env \
  --env-key CODEX_API_KEY
```

## 常用运行与核对命令

```sh
# 运行产品价值展示基准（原始 Obsidian vs Obsidian + Task Center，同批次进 Eval Center）
pnpm run eval:exp:product

# 运行内部研发基准（仅跑 evals/dev/ 10 题）
pnpm run eval:exp:skill-ab
pnpm run eval:exp:models
pnpm run eval:exp:versions

# 只跑指定题目验证改动
pnpm exec niceeval exp product/task-center-astra product/overdue-and-time-audit-qa
pnpm exec niceeval exp skill-ab/codex-astra-with-skill dev/end-of-day-wrapup

# 核对当前成绩、历史轮次与原始 Attempt（区分实得零分与 zeroedByGate）
pnpm exec niceeval show
pnpm exec niceeval show runs --include-history
pnpm exec niceeval show run:<Run ID>
pnpm exec niceeval view

# 仅因重构源码失配且人工确认行为等价时，显式预览再采纳旧结果
pnpm exec niceeval accept --run <Run ID> --dry

# 自动生成中英文明暗主题 SVG 并同步 README 与 evals/RESULTS.md
pnpm run eval:sync-showcase
```
