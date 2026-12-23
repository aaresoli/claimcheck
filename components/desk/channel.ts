import type { DeskInput, DeskPlane, DeskResult } from "@/lib/desk/engine";
import type { DeskJob } from "./desk.worker";

type Reply<K> = K extends "check" ? DeskResult : DeskPlane;

/**
 * A line to the checker that always works on the newest question. One question is out at a time; while it is being
 * answered only the latest of the next ones is kept, so a fast drag or a fast typist never builds a queue.
 *
 * The checker runs in a Web Worker. Where a worker can't start, the same module is loaded into the page instead.
 */
export function openChannel<K extends DeskJob["kind"]>(kind: K, onReply: (result: Reply<K>) => void, onError: (message: string) => void) {
  let worker: Worker | null = null;
  let inPage = false;
  let closed = false;
  let busy = false;
  let next: DeskInput | null = null;

  const inThePage = async (input: DeskInput): Promise<Reply<K>> => {
    const { runDesk, runDeskPlane } = await import("@/lib/desk/engine");
    return (kind === "check" ? runDesk(input) : runDeskPlane(input)) as Reply<K>;
  };

  const inTheWorker = (input: DeskInput) =>
    new Promise<Reply<K>>((resolve, reject) => {
      worker ??= new Worker(new URL("./desk.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (e: MessageEvent<{ ok: true; result: Reply<K> } | { ok: false; error: string }>) => (e.data.ok ? resolve(e.data.result) : reject(new Error(e.data.error)));
      worker.onerror = () => {
        inPage = true;
        worker?.terminate();
        worker = null;
        inThePage(input).then(resolve, reject);
      };
      worker.postMessage({ kind, input } satisfies DeskJob);
    });

  const run = async (input: DeskInput) => {
    if (inPage) return inThePage(input);
    try {
      return await inTheWorker(input);
    } catch (error) {
      if (worker) throw error;
      inPage = true;
      return inThePage(input);
    }
  };

  const pump = async () => {
    if (busy || !next || closed) return;
    const input = next;
    next = null;
    busy = true;
    try {
      const result = await run(input);
      if (!closed) onReply(result);
    } catch (error) {
      if (!closed) onError(error instanceof Error ? error.message : String(error));
    } finally {
      busy = false;
      void pump();
    }
  };

  return {
    ask(input: DeskInput) {
      next = input;
      void pump();
    },
    close() {
      closed = true;
      worker?.terminate();
      worker = null;
    },
  };
}
