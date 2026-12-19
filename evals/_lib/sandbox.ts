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
import { AUDIT_LOG_PATH } from "./vault.ts";
import { appendLargeVaultSteps, LARGE_VAULT_CAPABILITY } from "./vault-large.ts";

export const EVAL_VAULT_DIR = path.resolve(__dirname, "..", "fixtures", "vault");
export const EVAL_VAULT_CAPABILITY = "eval-vault";

export interface CodexAdapterOptions {
  withSkill: boolean;
  skillPath?: string;
  apiKey?: string | (() => string);
  baseUrl?: string | (() => string | undefined);
  headers?: Readonly<Record<string, string>> | (() => Readonly<Record<string, string>>);
}

/**
 * 所有实验默认走统一的公网网关（`CODEX_BASE_URL` + `CODEX_API_KEY` + NiceEval 原生 CF Access 头），
 * 避免在模块加载期按环境变量动态漂移模型名或路由组。
 */
export function createCodexAdapter(options: CodexAdapterOptions) {
  const skillPath = options.skillPath ?? "skills/obsidian-task-center";
  return codexAgent({
    ...(options.apiKey !== undefined ? { apiKey: options.apiKey } : {}),
    ...(options.baseUrl !== undefined ? { baseUrl: options.baseUrl } : {}),
    ...(options.headers !== undefined ? { headers: options.headers } : {}),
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

/**
 * 所有沙箱共享的底层 rare 层：Node 26.15.1 + 锁定版本 Codex CLI 0.178.0。
 * 严格按 changeFrequency 递增顺序（rare → normal → frequent）排布，消除 before-cache 频率倒挂。
 */
function createRuntimeBaseSandbox() {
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
    );
}

export interface TaskCenterSandboxOptions {
  shimPath?: string;
  largeVault?: boolean;
}

/**
 * Instabox minimal 沙箱（Obsidian + Task Center）：
 * 1. rare: 安装 Node 26.15.1 与 Codex CLI 0.178.0
 * 2. normal: 上传并安装 `obsidian` CLI shim、上传静态评估库、按需扩展 413 篇大库
 * 3. frequent: 清理 CLI 审计日志
 */
export function createTaskCenterSandbox(options: TaskCenterSandboxOptions = {}) {
  const shimPath =
    options.shimPath ?? path.resolve(__dirname, "..", "_shim", "dist", "obsidian.mjs");
  let sb = createRuntimeBaseSandbox()
    .before(
      uploadFile({
        id: "upload-obsidian-shim",
        source: pathToFileURL(shimPath),
        to: "/tmp/obsidian-shim.mjs",
        changeFrequency: changeFrequency.normal,
      }),
    )
    .before(
      shell({
        id: "install-obsidian-bin",
        user: "root",
        changeFrequency: changeFrequency.normal,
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
    );

  if (options.largeVault) {
    sb = appendLargeVaultSteps(sb, EVAL_VAULT_CAPABILITY);
  }

  return sb.before(
    shell({
      id: "reset-obsidian-audit-log",
      label: "清理 CLI 审计日志",
      user: "root",
      command: `rm -f ${AUDIT_LOG_PATH}`,
      changeFrequency: changeFrequency.frequent,
      requires: options.largeVault ? [LARGE_VAULT_CAPABILITY] : [EVAL_VAULT_CAPABILITY],
    }),
  );
}

export const taskCenterSandbox = createTaskCenterSandbox();
export const taskCenterLargeSandbox = createTaskCenterSandbox({ largeVault: true });

export interface VanillaObsidianSandboxOptions {
  largeVault?: boolean;
}

/**
 * 原始 Obsidian 沙箱（Without Task Center）：
 * 与 taskCenterSandbox 共享完全相同的 Node/Codex 底层和 Vault，
 * 只安装原生 Obsidian CLI（不含 task-center 命令），清空社区插件列表并移除插件目录。
 */
export function createVanillaObsidianSandbox(options: VanillaObsidianSandboxOptions = {}) {
  const vanillaShimPath = path.resolve(__dirname, "..", "_shim", "dist", "obsidian-vanilla.mjs");
  let sb = createRuntimeBaseSandbox()
    .before(
      uploadFile({
        id: "upload-obsidian-vanilla-shim",
        source: pathToFileURL(vanillaShimPath),
        to: "/tmp/obsidian-vanilla-shim.mjs",
        changeFrequency: changeFrequency.normal,
      }),
    )
    .before(
      shell({
        id: "install-obsidian-vanilla-bin",
        user: "root",
        changeFrequency: changeFrequency.normal,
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
    );

  if (options.largeVault) {
    sb = appendLargeVaultSteps(sb, EVAL_VAULT_CAPABILITY);
  }

  return sb.before(
    shell({
      id: "strip-task-center-plugin",
      label: "移除 Task Center 插件配置（原始 Obsidian 环境）",
      user: "root",
      command: `rm -rf .obsidian/plugins/task-center && printf '[]\\n' > .obsidian/community-plugins.json && rm -f ${AUDIT_LOG_PATH}`,
      changeFrequency: changeFrequency.frequent,
      requires: options.largeVault ? [LARGE_VAULT_CAPABILITY] : [EVAL_VAULT_CAPABILITY],
    }),
  );
}

export const vanillaObsidianSandbox = createVanillaObsidianSandbox();
export const vanillaObsidianLargeSandbox = createVanillaObsidianSandbox({ largeVault: true });
