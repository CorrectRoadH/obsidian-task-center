import path from "node:path";
import { pathToFileURL } from "node:url";
import { codexAgent } from "niceeval/adapter";
import {
  changeFrequency,
  instaboxSandbox,
  sandboxLayer,
  shell,
  uploadDirectory,
  uploadFile,
  writeText,
} from "niceeval/sandbox";
import { cloudflareAccessHeaders, loadRepoEnv } from "./env.ts";
import { AUDIT_LOG_PATH } from "./vault.ts";

loadRepoEnv();

const CODEX_BASE_URL = process.env.CODEX_BASE_URL?.trim();
const MAGPIE_BASE_URL = process.env.MAGPIE_BASE_URL?.trim() || "https://magpie.350124.xyz/v1";
const OPENCODE_GO_OPENAI_BASE_URL = "https://opencode.ai/inference/go/openai/v1";

export const EVAL_VAULT_DIR = path.resolve(__dirname, "..", "fixtures", "vault");
export const EVAL_VAULT_CAPABILITY = "eval-vault";

export interface CodexAdapterOptions {
  withSkill: boolean;
  skillPath?: string;
  apiKey?: string | (() => string);
  baseUrl?: string | (() => string | undefined);
  headers?: Readonly<Record<string, string>> | (() => Readonly<Record<string, string>>);
}

export function createCodexAdapter(options: CodexAdapterOptions) {
  const baseUrl = options.baseUrl !== undefined ? options.baseUrl : CODEX_BASE_URL;
  const headers =
    options.headers !== undefined
      ? options.headers
      : options.baseUrl === undefined
        ? cloudflareAccessHeaders()
        : undefined;
  const skillPath = options.skillPath ?? "skills/obsidian-task-center";
  return codexAgent({
    ...(options.apiKey !== undefined ? { apiKey: options.apiKey } : {}),
    ...(baseUrl ? { baseUrl } : {}),
    ...(headers ? { headers } : {}),
    ...(options.withSkill
      ? {
          skills: [
            {
              kind: "local" as const,
              path: skillPath,
            },
          ],
        }
      : {}),
  });
}

export function releaseVersionArtifacts(version: string): {
  shimPath: string;
  skillPath: string;
} {
  return {
    shimPath: path.resolve(__dirname, "..", "_shim", "dist", "versions", version, "obsidian.mjs"),
    skillPath: `evals/_shim/dist/versions/${version}/skills/obsidian-task-center`,
  };
}

/**
 * 优先使用 Magpie 网关（`MAGPIE_API_KEY` + `https://magpie.350124.xyz/v1`），
 * 未配置 `MAGPIE_API_KEY` 时自动回退到 OpenCode Go OpenAI Responses 兼容入口（`OPENCODE_API_KEY`）。
 */
export function resolveMagpieOrOpenCodeModel(opts: {
  magpieModel: string;
  opencodeModel: string;
}): {
  provider: "magpie" | "opencode-go";
  model: string;
  apiKey: () => string;
  baseUrl: string;
} {
  loadRepoEnv();
  const magpieKey = process.env.MAGPIE_API_KEY?.trim();
  if (magpieKey) {
    return {
      provider: "magpie",
      model: opts.magpieModel,
      apiKey: () => process.env.MAGPIE_API_KEY?.trim() ?? "",
      baseUrl: MAGPIE_BASE_URL,
    };
  }
  return {
    provider: "opencode-go",
    model: opts.opencodeModel,
    apiKey: () => process.env.OPENCODE_API_KEY?.trim() ?? "",
    baseUrl: OPENCODE_GO_OPENAI_BASE_URL,
  };
}

export interface VaultOverlayOptions {
  idPrefix: string;
  today?: string;
  dailyNotesEnabled?: boolean;
  dailyNotesFolder?: string;
  dailyNotesFormat?: string;
  taskFormatFlavor?: "tasks" | "dataview";
  weekStartsOn?: 0 | 1;
  extraSettings?: Record<string, unknown>;
  extraFiles?: Record<string, string>;
}

/**
 * 在基础评估 Vault 之上声明式覆盖插件设置或追加测试文件。
 * 通过 `requires: [EVAL_VAULT_CAPABILITY]` 确保在目录上传之后、首次 `t.send()` 之前执行。
 */
export function createVaultOverlay(opts: VaultOverlayOptions) {
  let layer = sandboxLayer();

  if (opts.today !== undefined) {
    layer = layer.before(
      writeText({
        id: `${opts.idPrefix}-clock`,
        label: "覆盖评估时钟配置",
        path: ".obsidian/eval-clock.json",
        text: JSON.stringify({ today: opts.today }, null, 2) + "\n",
        changeFrequency: changeFrequency.frequent,
        requires: [EVAL_VAULT_CAPABILITY],
      }),
    );
  }

  if (opts.dailyNotesEnabled !== undefined) {
    layer = layer.before(
      writeText({
        id: `${opts.idPrefix}-core-plugins`,
        label: "覆盖核心插件开关",
        path: ".obsidian/core-plugins.json",
        text: JSON.stringify({ "daily-notes": opts.dailyNotesEnabled }, null, 2) + "\n",
        changeFrequency: changeFrequency.frequent,
        requires: [EVAL_VAULT_CAPABILITY],
      }),
    );
  }

  if (opts.dailyNotesFolder !== undefined || opts.dailyNotesFormat !== undefined) {
    layer = layer.before(
      writeText({
        id: `${opts.idPrefix}-daily-notes`,
        label: "覆盖日记插件配置",
        path: ".obsidian/daily-notes.json",
        text:
          JSON.stringify(
            {
              folder: opts.dailyNotesFolder ?? "Daily",
              format: opts.dailyNotesFormat ?? "YYYY-MM-DD",
            },
            null,
            2,
          ) + "\n",
        changeFrequency: changeFrequency.frequent,
        requires: [EVAL_VAULT_CAPABILITY],
      }),
    );
  }

  if (
    opts.taskFormatFlavor !== undefined ||
    opts.weekStartsOn !== undefined ||
    opts.extraSettings !== undefined
  ) {
    layer = layer.before(
      writeText({
        id: `${opts.idPrefix}-task-center-settings`,
        label: "覆盖 Task Center 插件配置",
        path: ".obsidian/plugins/task-center/data.json",
        text:
          JSON.stringify(
            {
              taskFormatFlavor: opts.taskFormatFlavor ?? "tasks",
              weekStartsOn: opts.weekStartsOn ?? 1,
              stampCreated: true,
              ...opts.extraSettings,
            },
            null,
            2,
          ) + "\n",
        changeFrequency: changeFrequency.frequent,
        requires: [EVAL_VAULT_CAPABILITY],
      }),
    );
  }

  if (opts.extraFiles) {
    let idx = 0;
    for (const [relPath, text] of Object.entries(opts.extraFiles)) {
      idx += 1;
      layer = layer.before(
        writeText({
          id: `${opts.idPrefix}-file-${idx}`,
          label: `写入场景附加文件 ${relPath}`,
          path: relPath,
          text,
          changeFrequency: changeFrequency.frequent,
          requires: [EVAL_VAULT_CAPABILITY],
        }),
      );
    }
  }

  return layer;
}

export interface TaskCenterSandboxOptions {
  shimPath?: string;
}

/**
 * Instabox minimal 沙箱基础层：
 * 1. 安装 Node 26.15.1 与 Codex CLI
 * 2. 上传指定版本的 `obsidian` CLI shim（默认当前工作区编译产物），安装到 `/usr/local/bin/obsidian`
 * 3. 声明式上传静态大评估库 `evals/fixtures/vault/` 到工作目录根
 * 4. 清理 CLI 审计日志
 */
export function createTaskCenterSandbox(options: TaskCenterSandboxOptions = {}) {
  const shimPath =
    options.shimPath ?? path.resolve(__dirname, "..", "_shim", "dist", "obsidian.mjs");
  return instaboxSandbox({
    templateId: "minimal",
    lifetimeMs: 60 * 60 * 1000,
    spec: "instabox-medium",
  })
    .before(
      shell({
        id: "install-node-26.15.1",
        user: "root",
        changeFrequency: changeFrequency.rare,
        command:
          "rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack && curl -fsSL https://nodejs.org/dist/v26.15.1/node-v26.15.1-linux-x64.tar.xz | tar -xJf - -C /usr/local --strip-components=1 && node -v",
      }),
    )
    .before(
      shell({
        id: "codex-cli-0.178.0",
        user: "root",
        changeFrequency: changeFrequency.rare,
        command:
          'set -eu; d=$(mktemp -d); curl -fsSL https://registry.npmjs.org/@openai/codex/-/codex-0.178.0-linux-x64.tgz -o "$d/codex.tgz"; echo "ffc85ecfa99925ddfb8b5c35b15ea407ad3b0e6b  $d/codex.tgz" | sha1sum -c -; rm -rf /usr/local/lib/codex; mkdir -p /usr/local/lib/codex; tar -xzf "$d/codex.tgz" -C /usr/local/lib/codex --strip-components=1; rm -rf "$d"; bin=/usr/local/lib/codex/vendor/x86_64-unknown-linux-musl/bin/codex; chmod +x "$bin"; ln -sfn "$bin" /usr/local/bin/codex; ln -sfn "$bin" /usr/local/bin/apply_patch; codex --version',
      }),
    )
    .before(
      uploadFile({
        id: "upload-obsidian-shim",
        source: pathToFileURL(shimPath),
        to: "/tmp/obsidian-shim.mjs",
      }),
    )
    .before(
      shell({
        id: "install-obsidian-bin",
        user: "root",
        command:
          "install -d -m 755 /usr/local/lib/obsidian-shim && install -m 755 /tmp/obsidian-shim.mjs /usr/local/lib/obsidian-shim/obsidian.mjs && rm -f /tmp/obsidian-shim.mjs && ln -sfn /usr/local/lib/obsidian-shim/obsidian.mjs /usr/local/bin/obsidian && obsidian version",
      }),
    )
    .before(
      uploadDirectory({
        id: "upload-eval-vault",
        label: "上传评估 Obsidian Vault",
        source: pathToFileURL(EVAL_VAULT_DIR),
        to: ".",
        changeFrequency: changeFrequency.normal,
        provides: [EVAL_VAULT_CAPABILITY],
      }),
    )
    .before(
      shell({
        id: "reset-obsidian-audit-log",
        label: "清理 CLI 审计日志",
        user: "root",
        command: `rm -f ${AUDIT_LOG_PATH}`,
        changeFrequency: changeFrequency.frequent,
        requires: [EVAL_VAULT_CAPABILITY],
      }),
    );
}

export const taskCenterSandbox = createTaskCenterSandbox();

/**
 * 原始 Obsidian 沙箱（Without Task Center）：
 * 与 taskCenterSandbox 完全相同的 Node 26.15.1、Codex CLI 与 100+ 篇笔记 Vault，
 * 唯一区别是只安装原生 Obsidian CLI（不含 task-center 插件命令），清空社区插件列表并移除插件目录。
 */
export function createVanillaObsidianSandbox() {
  const vanillaShimPath = path.resolve(__dirname, "..", "_shim", "dist", "obsidian-vanilla.mjs");
  return instaboxSandbox({
    templateId: "minimal",
    lifetimeMs: 60 * 60 * 1000,
    spec: "instabox-medium",
  })
    .before(
      shell({
        id: "install-node-26.15.1",
        user: "root",
        changeFrequency: changeFrequency.rare,
        command:
          "rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack && curl -fsSL https://nodejs.org/dist/v26.15.1/node-v26.15.1-linux-x64.tar.xz | tar -xJf - -C /usr/local --strip-components=1 && node -v",
      }),
    )
    .before(
      shell({
        id: "codex-cli-0.178.0",
        user: "root",
        changeFrequency: changeFrequency.rare,
        command:
          'set -eu; d=$(mktemp -d); curl -fsSL https://registry.npmjs.org/@openai/codex/-/codex-0.178.0-linux-x64.tgz -o "$d/codex.tgz"; echo "ffc85ecfa99925ddfb8b5c35b15ea407ad3b0e6b  $d/codex.tgz" | sha1sum -c -; rm -rf /usr/local/lib/codex; mkdir -p /usr/local/lib/codex; tar -xzf "$d/codex.tgz" -C /usr/local/lib/codex --strip-components=1; rm -rf "$d"; bin=/usr/local/lib/codex/vendor/x86_64-unknown-linux-musl/bin/codex; chmod +x "$bin"; ln -sfn "$bin" /usr/local/bin/codex; ln -sfn "$bin" /usr/local/bin/apply_patch; codex --version',
      }),
    )
    .before(
      uploadFile({
        id: "upload-obsidian-vanilla-shim",
        source: pathToFileURL(vanillaShimPath),
        to: "/tmp/obsidian-vanilla-shim.mjs",
      }),
    )
    .before(
      shell({
        id: "install-obsidian-vanilla-bin",
        user: "root",
        command:
          "install -d -m 755 /usr/local/lib/obsidian-shim && install -m 755 /tmp/obsidian-vanilla-shim.mjs /usr/local/lib/obsidian-shim/obsidian.mjs && rm -f /tmp/obsidian-vanilla-shim.mjs && ln -sfn /usr/local/lib/obsidian-shim/obsidian.mjs /usr/local/bin/obsidian && obsidian version",
      }),
    )
    .before(
      uploadDirectory({
        id: "upload-eval-vault",
        label: "上传评估 Obsidian Vault",
        source: pathToFileURL(EVAL_VAULT_DIR),
        to: ".",
        changeFrequency: changeFrequency.normal,
        provides: [EVAL_VAULT_CAPABILITY],
      }),
    )
    .before(
      shell({
        id: "strip-task-center-plugin",
        label: "移除 Task Center 插件配置（原始 Obsidian 环境）",
        user: "root",
        command: `rm -rf .obsidian/plugins/task-center && printf '[]\\n' > .obsidian/community-plugins.json && rm -f ${AUDIT_LOG_PATH}`,
        changeFrequency: changeFrequency.frequent,
        requires: [EVAL_VAULT_CAPABILITY],
      }),
    );
}

export const vanillaObsidianSandbox = createVanillaObsidianSandbox();
