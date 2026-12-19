import path from "node:path";
import { pathToFileURL } from "node:url";
import { changeFrequency, shell, uploadFile } from "niceeval/sandbox";

export const LARGE_VAULT_CAPABILITY = "eval-vault-large";
export const LARGE_VAULT_GENERATOR_PATH = path.resolve(__dirname, "generate-large-vault.mjs");

/**
 * 在基础 106 篇评估 Vault 之上确定性扩展至 413 篇笔记 / 669 条任务的重度真实规模库。
 * 保持 `changeFrequency.normal` 并插在任何 `frequent` 清理步骤之前，避免 before-cache 频率倒挂。
 */
export function appendLargeVaultSteps<T extends { before: (...args: any[]) => T }>(
  sandbox: T,
  vaultCapability: string,
): T {
  return sandbox
    .before(
      uploadFile({
        id: "upload-large-vault-generator",
        label: "上传重度评估库确定性生成器",
        source: pathToFileURL(LARGE_VAULT_GENERATOR_PATH),
        to: "/tmp/generate-large-vault.mjs",
        changeFrequency: changeFrequency.normal,
      }),
    )
    .before(
      shell({
        id: "generate-large-vault-v2",
        label: "确定性扩展重度评估 Vault（413 笔记 / 669 任务）",
        command: "node /tmp/generate-large-vault.mjs . && rm -f /tmp/generate-large-vault.mjs",
        changeFrequency: changeFrequency.normal,
        requires: [vaultCapability],
        provides: [LARGE_VAULT_CAPABILITY],
      }),
    );
}
