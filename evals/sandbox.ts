import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  changeFrequency,
  instaboxSandbox,
  shell,
  uploadDirectory,
  uploadFile,
} from "niceeval/sandbox";

const REPO_ROOT = path.resolve(__dirname, "..");
const EVAL_VAULT_DIR = path.resolve(__dirname, "fixtures", "vault");
const LARGE_VAULT_GENERATOR_PATH = path.resolve(__dirname, "fixtures", "generate-large-vault.mjs");
const SHIFT_DATES_SCRIPT_PATH = path.resolve(__dirname, "fixtures", "shift-vault-dates.mjs");

export const EVAL_VAULT_CAPABILITY = "eval-vault";
export const VAULT_PREPARED_CAPABILITY = "eval-vault-prepared";

/** Obsidian 运行期可能更新的桌面态文件，不计入 Agent 对 Vault 内容的修改。 */
export const OBSIDIAN_DIFF_IGNORE = [
  ".obsidian/workspace.json",
  ".obsidian/plugins/task-center/.local-storage.json",
];

const OBSIDIAN_VERSION = "1.15.1";
const OBSIDIAN_DEB_URL = `https://github.com/obsidianmd/obsidian-releases/releases/download/v${OBSIDIAN_VERSION}/obsidian_${OBSIDIAN_VERSION}_amd64.deb`;
const RELEASE_REPO = "CorrectRoadH/obsidian-task-center";

export const CODEX_VERSION = "0.178.0";
export const CODEX_CONFIG_FILE = "evals/codex.toml";

/**
 * 在 agent 安装（含历史版本 Release 与 Repo Skill）完成后、Agent 启动前屏蔽 GitHub 出口，
 * 防止沙箱内模型直接 curl 公开仓库的评测源码或基线偷读 SKILL.md，同时保持模型推理网关可达。
 */
export const BLOCK_GITHUB_EGRESS = shell(
  [
    "set -eu",
    'if ! grep -q "niceeval-block-github" /etc/hosts; then',
    "  cat >> /etc/hosts <<'EOF'",
    "# niceeval-block-github",
    "127.0.0.1 github.com api.github.com raw.githubusercontent.com codeload.github.com objects.githubusercontent.com",
    "::1 github.com api.github.com raw.githubusercontent.com codeload.github.com objects.githubusercontent.com",
    "EOF",
    "fi",
  ].join("\n"),
  { user: "root" },
);

function createObsidianBaseSandbox() {
  return instaboxSandbox({
    templateId: "minimal",
    lifetimeMs: 60 * 60 * 1000,
    spec: "instabox-medium",
  })
    .before(
      shell({
        id: `install-obsidian-${OBSIDIAN_VERSION}`,
        label: `安装真实 Obsidian ${OBSIDIAN_VERSION} 与 Xvfb`,
        user: "root",
        changeFrequency: changeFrequency.rare,
        command: [
          "set -eu",
          "export DEBIAN_FRONTEND=noninteractive",
          "apt-get update -qq",
          "apt-get install -y -qq xvfb dbus-x11 libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 libxkbcommon0 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2t64 libgtk-3-0 libnotify4 libxss1 libxtst6 xdg-utils libsecret-1-0 >/dev/null",
          `curl -fsSL -o /tmp/obsidian.deb "${OBSIDIAN_DEB_URL}"`,
          "dpkg -i /tmp/obsidian.deb >/dev/null",
          "rm -f /tmp/obsidian.deb",
          "ln -sfn /opt/Obsidian/obsidian-cli /usr/local/bin/obsidian",
          "install -d -m 1777 /opt/obsidian-eval",
        ].join(" && "),
      }),
    )
    .before(
      shell({
        id: `codex-cli-${CODEX_VERSION}`,
        label: `预装 Codex CLI ${CODEX_VERSION}`,
        user: "root",
        changeFrequency: changeFrequency.rare,
        command:
          'set -eu; d=$(mktemp -d); curl -fsSL https://registry.npmjs.org/@openai/codex/-/codex-0.178.0-linux-x64.tgz -o "$d/codex.tgz"; echo "ffc85ecfa99925ddfb8b5c35b15ea407ad3b0e6b  $d/codex.tgz" | sha1sum -c -; rm -rf /usr/local/lib/codex; mkdir -p /usr/local/lib/codex; tar -xzf "$d/codex.tgz" -C /usr/local/lib/codex --strip-components=1; rm -rf "$d"; bin=/usr/local/lib/codex/vendor/x86_64-unknown-linux-musl/bin/codex; chmod +x "$bin"; ln -sfn "$bin" /usr/local/bin/codex; ln -sfn "$bin" /usr/local/bin/apply_patch; codex --version',
      }),
    );
}

function appendVaultPreparation<T extends { before: (...args: any[]) => T }>(
  sb: T,
  largeVault: boolean,
): T {
  let next = sb.before(
    uploadDirectory({
      id: "upload-eval-vault",
      label: "上传基础评估 Vault",
      source: pathToFileURL(EVAL_VAULT_DIR),
      to: ".",
      changeFrequency: changeFrequency.normal,
      provides: [EVAL_VAULT_CAPABILITY],
    }),
  );

  if (largeVault) {
    next = next
      .before(
        uploadFile({
          id: "upload-large-vault-generator",
          label: "上传重度评估库生成器",
          source: pathToFileURL(LARGE_VAULT_GENERATOR_PATH),
          to: "/tmp/generate-large-vault.mjs",
          changeFrequency: changeFrequency.normal,
        }),
      )
      .before(
        shell({
          id: "generate-large-vault",
          label: "扩展重度评估 Vault（413 笔记 / 669 任务）",
          command: "node /tmp/generate-large-vault.mjs . && rm -f /tmp/generate-large-vault.mjs",
          changeFrequency: changeFrequency.normal,
          requires: [EVAL_VAULT_CAPABILITY],
        }),
      );
  }

  return next.before(
    uploadFile({
      id: "upload-date-shifter",
      label: "上传相对日期平移脚本",
      source: pathToFileURL(SHIFT_DATES_SCRIPT_PATH),
      to: "/opt/obsidian-eval/shift-vault-dates.mjs",
      changeFrequency: changeFrequency.normal,
    }),
  );
}

/**
 * 每次在真实 Attempt Machine 上执行（不可缓存）：
 * 1. 按当前容器真实当天日期平移 Vault（避免复用昨日快照导致日期过期）
 * 2. 在本机启动 Xvfb 与真实 Obsidian 1.15.1 后台进程（快照不保存运行中进程）
 */
function runtimeShiftAndLaunchCommand(withTaskCenter: boolean): string {
  const lines = [
    "set -eu",
    "node /opt/obsidian-eval/shift-vault-dates.mjs .",
    'VAULT="$(pwd)"',
    'mkdir -p "$HOME/.config/obsidian"',
    `cat > "$HOME/.config/obsidian/obsidian.json" <<EOF
{"vaults":{"evalvault0000001":{"path":"$VAULT","ts":$(date +%s)000,"open":true}},"cli":true}
EOF`,
    "rm -f /tmp/.X99-lock",
    "nohup Xvfb :99 -screen 0 1280x800x24 -nolisten tcp </dev/null >/tmp/xvfb.log 2>&1 &",
    "sleep 1",
    "nohup env DISPLAY=:99 dbus-run-session -- /opt/Obsidian/obsidian --no-sandbox --disable-gpu --disable-software-rasterizer </dev/null >/tmp/obsidian.log 2>&1 &",
    "echo $! > /tmp/obsidian.pid",
    'ready=""',
    "for i in $(seq 1 30); do",
    '  if obsidian version >/dev/null 2>&1; then ready="1"; break; fi',
    "  sleep 1",
    "done",
    'if [ -z "$ready" ]; then tail -n 40 /tmp/obsidian.log >&2 || true; exit 1; fi',
  ];

  if (withTaskCenter) {
    lines.push(
      "obsidian plugins:restrict off >/dev/null",
      'tc_ready=""',
      "for i in $(seq 1 30); do",
      '  if obsidian task-center >/dev/null 2>&1; then tc_ready="1"; break; fi',
      "  sleep 1",
      "done",
      'if [ -z "$tc_ready" ]; then tail -n 40 /tmp/obsidian.log >&2 || true; exit 1; fi',
    );
  }

  return lines.join("\n");
}

export function createTaskCenterSandbox(options: {
  readonly pluginVersion?: string;
  readonly largeVault?: boolean;
} = {}) {
  let sb = appendVaultPreparation(createObsidianBaseSandbox(), Boolean(options.largeVault));

  if (options.pluginVersion) {
    const ver = options.pluginVersion;
    const base = `https://github.com/${RELEASE_REPO}/releases/download/${ver}`;
    sb = sb.before(
      shell({
        id: `install-task-center-release-${ver}`,
        label: `下载 Task Center ${ver} 真实发布产物`,
        command: [
          "set -eu",
          "mkdir -p .obsidian/plugins/task-center",
          `curl -fsSL -o .obsidian/plugins/task-center/main.js "${base}/main.js"`,
          `curl -fsSL -o .obsidian/plugins/task-center/manifest.json "${base}/manifest.json"`,
          `curl -fsSL -o .obsidian/plugins/task-center/styles.css "${base}/styles.css"`,
        ].join(" && "),
        changeFrequency: changeFrequency.normal,
        requires: [EVAL_VAULT_CAPABILITY],
        provides: [VAULT_PREPARED_CAPABILITY],
      }),
    );
  } else {
    sb = sb
      .before(
        uploadFile({
          id: "upload-task-center-main",
          label: "上传当前构建的 Task Center main.js",
          source: pathToFileURL(path.join(REPO_ROOT, "main.js")),
          to: ".obsidian/plugins/task-center/main.js",
          changeFrequency: changeFrequency.normal,
          requires: [EVAL_VAULT_CAPABILITY],
        }),
      )
      .before(
        uploadFile({
          id: "upload-task-center-manifest",
          label: "上传 Task Center manifest.json",
          source: pathToFileURL(path.join(REPO_ROOT, "manifest.json")),
          to: ".obsidian/plugins/task-center/manifest.json",
          changeFrequency: changeFrequency.normal,
          requires: [EVAL_VAULT_CAPABILITY],
          provides: [VAULT_PREPARED_CAPABILITY],
        }),
      );
  }

  return sb.before(async (sandbox, context) => {
    context.progress({ message: "按当天日期平移 Vault 并启动真实 Obsidian (Task Center)" });
    await sandbox.runShellOrThrow(runtimeShiftAndLaunchCommand(true));
  });
}

export const taskCenterSandbox = createTaskCenterSandbox();
export const taskCenterLargeSandbox = createTaskCenterSandbox({ largeVault: true });

export const vanillaObsidianLargeSandbox = appendVaultPreparation(createObsidianBaseSandbox(), true)
  .before(
    shell({
      id: "strip-task-center-plugin",
      label: "移除 Task Center 插件（真实原始 Obsidian 对照组）",
      command: "rm -rf .obsidian/plugins/task-center && printf '[]\\n' > .obsidian/community-plugins.json",
      changeFrequency: changeFrequency.normal,
      requires: [EVAL_VAULT_CAPABILITY],
      provides: [VAULT_PREPARED_CAPABILITY],
    }),
  )
  .before(async (sandbox, context) => {
    context.progress({ message: "按当天日期平移 Vault 并启动真实原始 Obsidian" });
    await sandbox.runShellOrThrow(runtimeShiftAndLaunchCommand(false));
  });
