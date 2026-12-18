# Obsidian Task Center 评估指南

本目录使用 [NiceEval](https://niceeval.com) 对 `obsidian-task-center` 的 CLI、Skill 与多版本行为做可复现的端到端评估。

- 评估用例：`evals/*.eval.ts`
- 实验定义：`experiments/`（`skill-ab/`、`models-with-skill/`、`versions/`）
- 沙箱与适配器：`evals/_lib/sandbox.ts`、`evals/_lib/env.ts`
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
  --models codex/gpt-6.3-astra,codex/gpt-6-luna \
  --alias gpt-6.3-astra=codex/gpt-6.3-astra \
  --alias gpt-6-luna=codex/gpt-6-luna \
  --write-env .env \
  --env-key CODEX_API_KEY
```

## 常用命令

```sh
# 预览某实验会跑哪些题（不花钱）
pnpm exec niceeval exp skill-ab/codex-astra-with-skill --dry

# 只跑指定题目验证改动
pnpm exec niceeval exp skill-ab/codex-astra-with-skill end-of-day-wrapup

# 查看运行结果与用量/缓存命中率
pnpm exec niceeval show
pnpm exec niceeval view
```
