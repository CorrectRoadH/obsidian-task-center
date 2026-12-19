import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import type { Reporter, ReporterEvent } from "niceeval";

const execFileAsync = promisify(execFile);

export interface EvalCenterOptions {
  url?: string;
  project: string;
  projectName?: string;
  cwd?: string;
  redact?: boolean;
}

function normalizeUrl(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  return trimmed ? trimmed.replace(/\/+$/, "") : null;
}

async function postJson(url: string, body: unknown, timeoutMs: number): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  timer.unref?.();
  try {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch {
    // Best-effort live reporting: never interrupt or fail local evals.
  } finally {
    clearTimeout(timer);
  }
}

async function exportRunsViaCli(
  cwd: string,
  runIds: readonly string[],
  outPath: string,
  redact: boolean,
): Promise<void> {
  const localBin = resolve(cwd, "node_modules/.bin/niceeval");
  const bin = existsSync(localBin) ? localBin : "niceeval";
  const baseArgs = ["run", "export", ...runIds.flatMap((id) => ["--run", id]), "--out", outPath];
  if (redact) {
    try {
      await execFileAsync(bin, [...baseArgs, "--public"], { cwd, timeout: 180_000 });
      return;
    } catch (err) {
      const stderr = String((err as { stderr?: unknown })?.stderr ?? "");
      if (!stderr.includes("unknown option") && !stderr.includes("--public")) {
        throw err;
      }
    }
  }
  await execFileAsync(bin, baseArgs, { cwd, timeout: 180_000 });
}

/**
 * Reports live progress and uploads sealed `.niceeval` runs directly to Eval Center
 * when running `niceeval exp` locally. Disable via `EVAL_CENTER_DISABLE=1`.
 */
export function EvalCenterReporter(options: EvalCenterOptions): Reporter {
  const disabled =
    process.env.EVAL_CENTER_DISABLE === "1" ||
    process.env.EVAL_CENTER_DISABLE === "true" ||
    process.env.NICEEVAL_REPORT_DISABLE === "1";
  const baseUrl = normalizeUrl(
    process.env.EVAL_CENTER_URL ?? process.env.NICEEVAL_REPORT_URL ?? options.url,
  );
  if (disabled || !baseUrl) return {};

  const project = options.project.trim().toLowerCase();
  const cwd = options.cwd ?? process.cwd();
  const redact = options.redact !== false;
  const liveUrl = `${baseUrl}/api/projects/${encodeURIComponent(project)}/live`;
  const uploadUrl = `${baseUrl}/api/projects/${encodeURIComponent(project)}/upload`;

  let invocationId = `inv_${randomUUID()}`;
  let trackedRunIds: string[] = [];
  let heartbeat: NodeJS.Timeout | undefined;
  let liveQueue: Promise<void> = Promise.resolve();

  const sendLive = (event: Record<string, unknown>) => {
    const payload = options.projectName ? { events: [event], projectName: options.projectName } : event;
    liveQueue = liveQueue.then(() => postJson(liveUrl, payload, 6_000));
  };

  const stopHeartbeat = () => {
    if (heartbeat) {
      clearInterval(heartbeat);
      heartbeat = undefined;
    }
  };

  return {
    onInvocationStart(evals, shape) {
      invocationId = `inv_${randomUUID()}`;
      const runIdsObj: Record<string, string> = {};
      trackedRunIds = [];
      if (shape?.runIds) {
        for (const [expId, runId] of shape.runIds.entries()) {
          runIdsObj[expId] = runId;
          trackedRunIds.push(runId);
        }
      }
      sendLive({
        type: "invocation:start",
        invocationId,
        startedAt: new Date().toISOString(),
        evalIds: evals.map((e) => e.id),
        totalAttempts: shape?.totalAttempts ?? evals.length,
        runIds: runIdsObj,
      });
      stopHeartbeat();
      heartbeat = setInterval(() => {
        sendLive({ type: "heartbeat", invocationId, at: new Date().toISOString() });
      }, 25_000);
      heartbeat.unref?.();
    },

    onEvent(event: ReporterEvent) {
      if (event.type === "eval:start") {
        sendLive({
          type: "eval:start",
          invocationId,
          evalId: event.eval.id,
          experimentId: event.experimentId,
          attempt: event.attempt,
          model: event.model,
          at: new Date().toISOString(),
        });
      } else if ((event as { type: string }).type === "attempt:phase") {
        const phaseEvt = event as unknown as {
          evalId: string;
          experimentId?: string;
          attempt: number;
          phase: string;
        };
        sendLive({
          type: "attempt:phase",
          invocationId,
          evalId: phaseEvt.evalId,
          experimentId: phaseEvt.experimentId,
          attempt: phaseEvt.attempt,
          phase: phaseEvt.phase,
          at: new Date().toISOString(),
        });
      }
    },

    onEvalComplete(result) {
      sendLive({
        type: "eval:complete",
        invocationId,
        evalId: result.id,
        experimentId: result.experimentId,
        attempt: result.attempt,
        model: result.model,
        verdict: result.verdict,
        durationMs: result.durationMs,
        costUSD: result.estimatedCostUSD ?? result.usage?.costUSD,
        error: result.error?.message,
        at: new Date().toISOString(),
      });
    },

    async onInvocationComplete() {
      stopHeartbeat();
      let uploadedRunIds: string[] = [];
      if (trackedRunIds.length > 0) {
        const tempDir = await mkdtemp(join(tmpdir(), "eval-center-push-"));
        const outPath = join(tempDir, "runs.niceeval");
        try {
          await exportRunsViaCli(cwd, trackedRunIds, outPath, redact);
          const bytes = await readFile(outPath);
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 120_000);
          timer.unref?.();
          try {
            const headers: Record<string, string> = {
              "Content-Type": "application/octet-stream",
            };
            if (options.projectName) {
              headers["X-Eval-Center-Project-Name"] = encodeURIComponent(options.projectName);
            }
            const res = await fetch(uploadUrl, {
              method: "POST",
              headers,
              body: bytes,
              signal: controller.signal,
            });
            if (res.ok) {
              const payload = (await res.json().catch(() => ({}))) as {
                importedRunIds?: string[];
                updatedRunIds?: string[];
              };
              uploadedRunIds = [...(payload.importedRunIds ?? []), ...(payload.updatedRunIds ?? [])];
              console.error(
                `[eval-center] uploaded ${uploadedRunIds.length} run(s) -> ${baseUrl}/p/${encodeURIComponent(project)}`,
              );
            }
          } finally {
            clearTimeout(timer);
          }
        } catch {
          // Remote server unreachable or export skipped; local `.niceeval` record stays intact.
        } finally {
          await rm(tempDir, { recursive: true, force: true });
        }
      }
      sendLive({
        type: "invocation:complete",
        invocationId,
        status: "completed",
        completedAt: new Date().toISOString(),
        uploadedRunIds,
      });
      await liveQueue;
    },
  };
}
