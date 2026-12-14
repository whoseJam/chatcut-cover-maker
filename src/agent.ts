import type { Session, Sessions } from "@chatcut/plugin";

export async function designWithAgent(sessions: Sessions, text: string, signal: AbortSignal) {
  const id = await sessions.create();
  signal.throwIfAborted();
  return sessions.using(id, { source: "whosejam.cover-maker" }, async (ref) => {
    const { session } = await ref.ready;
    signal.throwIfAborted();
    const result = await session.prompt([{ type: "text", text }], "queue");
    if (!result.ok) throw result.error;
    try {
      return await waitForDesign(session, signal);
    } catch (error) {
      if (signal.aborted || session.getSnapshot().running) await session.cancel().catch(() => {});
      throw error;
    }
  });
}
export function waitForDesign(session: Session, signal: AbortSignal) {
  return new Promise<string>((resolve, reject) => {
    const stop = () => finish(Error("已停止设计"));
    const timer = setTimeout(() => finish(Error("设计超时，请检查项目会话")), 180000);
    let seenRunning = false;
    function finish(error?: Error, value = "") {
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
      unsubscribe();
      if (error) reject(error);
      else resolve(value);
    }
    function check() {
      const s = session.getSnapshot();
      const problem = s.promptError ?? s.lastAgentError;
      if (problem || s.openState === "error") return finish(problem ?? Error("无法打开设计会话"));
      if (s.running) {
        seenRunning = true;
        return;
      }
      const reply = s.messages.findLast((m) => m.role === "assistant");
      if (!reply && !seenRunning) return;
      const text = reply?.blocks
        .filter((b) => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
      if (!text) return finish(Error("会话已结束，未返回排版"));
      finish(undefined, text);
    }
    const unsubscribe = session.subscribe(check);
    signal.addEventListener("abort", stop, { once: true });
    if (signal.aborted) stop();
    else check();
  });
}
