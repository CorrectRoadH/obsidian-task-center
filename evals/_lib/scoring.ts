import { defineScoreMatch } from "niceeval/expect";

/** Continuous [0, 1] ratio of satisfied deterministic checks (inspired by Reader evals). */
export function processRatio(name: string) {
  return defineScoreMatch<readonly boolean[]>({
    name,
    score(checks) {
      if (checks.length === 0) return 1;
      return checks.filter(Boolean).length / checks.length;
    },
  });
}

export interface NamedCheck {
  readonly item: string;
  readonly ok: boolean;
  readonly detail?: string;
}

/**
 * 汇总一组具名确定性校验：
 * - 返回 `boolean[]` 供 `t.check(checks, processRatio(name)).score(n)` 连续计分；
 * - 返回 `failed` 列表供 `t.note(...)` 落盘，失败时一眼定位具体哪一条未满足。
 */
export function evaluateNamedChecks(items: readonly NamedCheck[]): {
  readonly checks: boolean[];
  readonly failed: string[];
} {
  const checks: boolean[] = [];
  const failed: string[] = [];
  for (const entry of items) {
    checks.push(entry.ok);
    if (!entry.ok) {
      failed.push(entry.detail ? `${entry.item} (${entry.detail})` : entry.item);
    }
  }
  return { checks, failed };
}
