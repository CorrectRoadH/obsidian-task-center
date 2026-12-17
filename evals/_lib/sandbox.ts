import path from "node:path";
import { pathToFileURL } from "node:url";
import { codexAgent } from "niceeval/adapter";
import {
  changeFrequency,
  instaboxSandbox,
  shell,
  uploadFile,
} from "niceeval/sandbox";
import { cloudflareAccessHeaders, loadRepoEnv } from "./env.ts";

loadRepoEnv();

const CODEX_BASE_URL = process.env.CODEX_BASE_URL?.trim();

export function createCodexAdapter(options: { withSkill: boolean }) {
  return codexAgent({
    ...(CODEX_BASE_URL ? { baseUrl: CODEX_BASE_URL } : {}),
    ...(cloudflareAccessHeaders() ? { headers: cloudflareAccessHeaders() } : {}),
    ...(options.withSkill
      ? {
          skills: [
            {
              kind: "local" as const,
              path: "skills/obsidian-task-center",
            },
          ],
        }
      : {}),
  });
}

/**
 * Instabox minimal 沙箱基础层：
 * 1. 安装 Node 24（供 NiceEval 内置 Codex CLI 与 obsidian CLI shim 运行）
 * 2. 上传由本仓库真实源码编译的 `obsidian` CLI shim，安装到 `/usr/local/bin/obsidian`
 * 3. 验证 `obsidian version` 与 `obsidian task-center` 可正常执行
 */
export const taskCenterSandbox = instaboxSandbox({
  templateId: "minimal",
  lifetimeMs: 60 * 60 * 1000,
  spec: "instabox-medium",
})
  .before(
    shell({
      id: "install-node-24",
      user: "root",
      changeFrequency: changeFrequency.rare,
      command:
        "rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack && curl -fsSL https://nodejs.org/dist/v24.22.2/node-v24.22.2-linux-x64.tar.xz | tar -xJf - -C /usr/local --strip-components=1 && node -v",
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
      source: pathToFileURL(path.resolve(__dirname, "..", "_shim", "dist", "obsidian.mjs")),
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
  );
