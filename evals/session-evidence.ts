type PublicTurn = {
  readonly status: "completed" | "failed" | "waiting";
  readonly events: readonly {
    readonly type: string;
    readonly operationId?: string;
    readonly operation?: { readonly kind: string };
  }[];
  readonly inputRequests?: readonly {
    readonly id?: string;
    readonly prompt?: string;
    readonly action?: string;
  }[];
  readonly reply: string;
};

/**
 * Deterministically tracks turns, HITL resumes, deduplicated tool calls, tokens, and wall-clock latency
 * across `t.send(...)` calls for non-scoring `t.note("会话效率", ...)` evidence.
 *
 * Wall time covers only `send`/reply calls (excluding outer host snapshot/check work).
 * HITL continues the same Turn; tool IDs are deduplicated per Turn so repeated projections count once.
 */
export function sessionEvidence() {
  const turns: { tools: Set<string>; reply: string }[] = [];
  let status: PublicTurn["status"] | undefined;
  let wallMs = 0;
  let hitlResumes = 0;

  return {
    async record<T extends PublicTurn>(
      pending: Promise<T>,
      producedTurns?: () => readonly PublicTurn[],
    ): Promise<T> {
      const startedAt = performance.now();
      const turn = await pending;
      wallMs += performance.now() - startedAt;
      const batch = producedTurns?.();
      for (const item of batch && batch.length > 0 ? batch : [turn]) {
        if (status === "waiting") hitlResumes++;
        else turns.push({ tools: new Set(), reply: "" });
        const evidence = turns.at(-1)!;
        if (item.reply.trim().length > 0) evidence.reply = item.reply;
        for (const event of item.events) {
          if (event.type === "operation.started" && event.operation?.kind === "tool" && event.operationId) {
            evidence.tools.add(event.operationId);
          }
        }
        status = item.status;
      }
      return turn;
    },
    efficiency(totalTokens: { readonly state: string }) {
      return {
        turns: turns.length,
        hitlResumes,
        toolCalls: turns.reduce((sum, turn) => sum + turn.tools.size, 0),
        totalTokens: JSON.parse(JSON.stringify(totalTokens)),
        wallMs: Math.round(wallMs),
      };
    },
  };
}
