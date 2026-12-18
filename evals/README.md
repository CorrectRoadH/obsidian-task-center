# Obsidian Task Center 评估指南

本目录使用 [NiceEval](https://niceeval.com) 对 `obsidian-task-center` 建立**两套**可复现的端到端评估体系：

1. **产品价值展示基准（Product Benchmark v2）**：`evals/product/*.eval.ts` + `experiments/product/`
   - 回答「作为普通用户，安装 Task Center 比原始 Obsidian 带来什么实际收益？」。
   - 同模型、同 **413 篇笔记 / 669 条任务**的重度 Vault（由 `evals/_lib/generate-large-vault.mjs` + `evals/_lib/vault-large.ts` 确定性扩展）、同 8 个零剧透跨文件自然语言工作流与 100% 纯结果导向的严格全对判分（宿主侧解析，零插件偏置），对比 **Vanilla Obsidian**（仅文件读写、Shell 与原生 Obsidian CLI，`obsidian-vanilla.mjs`）与 **Obsidian + Task Center**（插件 CLI + 配套 Skill）。
2. **内部研发基准（Development Benchmark）**：`evals/*.eval.ts` + `experiments/`（`skill-ab/`、`models-with-skill/`、`versions/`）
   - 回答「CLI 契约、解析器与 Skill 迭代是否持续进步或出现回归？」。
   - 覆盖 Skill A/B 对照、跨模型对比、四版本演进（`v1.11.0 → v2.4.0`）以及 Query DSL、`tc-id`、`if-version` 等插件内部机制验证。

- 沙箱与适配器：`evals/_lib/sandbox.ts`、`evals/_lib/vault-large.ts`、`evals/_lib/generate-large-vault.mjs`、`evals/_lib/env.ts`、`evals/_lib/host-grader.ts`
- 图表与 README 同步：`evals/_lib/sync-showcase.mts`（自动输出明暗自适应中英文 SVG 到 `assets/benchmarks/`）
- 阶段基准结果：[RESULTS.md](RESULTS.md)

## 凭据准备（独立隔离，禁止多仓共用）

评估在云端 Instabox 沙箱中运行，沙箱无法访问 Tailnet 内网域名（`*.350124.xyz`），因此 Codex 与 Judge 默认经公网入口 `https://ai.778917.xyz/v1`（Cloudflare Access + Magpie 推理网关双重鉴权，仅开放 `/v1/` 推理路径）访问。

运行前在仓库根目录维护未提交的 `.env`：

| 变量 | 用途 |
| --- | --- |
| `CODEX_BASE_URL` | 公网 OpenAI 兼容网关地址，默认 `https://ai.778917.xyz/v1` |
| `CODEX_API_KEY` | 本项目独立的 Magpie Gateway Key（带周花费上限与模型限制，不与其他评估仓共用） |
| `CF_ACCESS_CLIENT_ID` | 本项目独立的 Cloudflare Access Service Token Client ID |
| `CF_ACCESS_CLIENT_SECRET` | 本项目独立的 Cloudflare Access Service Token Client Secret |
| `INSTABOX_API_KEY` | Instabox 沙箱凭据 |
| `OPENCODE_API_KEY` | 可选，跑 `deepseek` / `muse` 实验时使用（OpenCode Go 入口） |
| `JUDGE_BASE_URL` / `JUDGE_API_KEY` | 可选，覆盖裁判模型入口；留空时复用 `CODEX_BASE_URL` + `CODEX_API_KEY` + CF Access 头 |

### 使用 `ai-key` 申请独立凭据

1. 申请独立的 Cloudflare Access Service Token（自动建策略并挂到 `ai.778917.xyz`）并写入 `.env`：

```sh
ai-key cf-access create obsidian-task-center-eval-ai --write-env .env
ai-key cf-access test --env .env
```

2. 申请本项目独立的 Magpie Gateway Key（带预算上限与裸模型名映射）并写入 `.env`：

```sh
ai-key magpie create obsidian-task-center-eval \
  --cost-week 30 \
  --models codex/gpt-6.3-astra,codex/gpt-6-luna,group/deepseek-v4-1-flash,auto/muse-ember-1.1 \
  --alias gpt-6.3-astra=codex/gpt-6.3-astra \
  --alias gpt-6-luna=codex/gpt-6-luna \
  --alias deepseek-v4.1-flash=group/deepseek-v4-1-flash \
  --alias muse-ember-1.1=auto/muse-ember-1.1 \
  --write-env .env \
  --env-key CODEX_API_KEY
```

## 常用命令

```sh
# 构建并验证 Task Center / 原始 Obsidian 两套 CLI shim
pnpm run eval:build-shim && pnpm run eval:test-shim

# 运行产品价值展示基准（原始 Obsidian vs Obsidian + Task Center）
pnpm run eval:exp:product

# 预览某实验会跑哪些题（不花钱）
pnpm exec niceeval exp product --dry
pnpm exec niceeval exp skill-ab/codex-astra-with-skill --dry

# 只跑指定题目验证改动
pnpm exec niceeval exp product/task-center-astra product/overdue-and-time-audit-qa

# 自动生成中英文明暗主题 SVG 并同步 README 与 evals/RESULTS.md
pnpm run eval:sync-showcase

# 查看运行结果与用量/缓存命中率
pnpm exec niceeval show
pnpm exec niceeval view
```
