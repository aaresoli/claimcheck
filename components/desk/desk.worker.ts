import { runDesk, runDeskPlane, type DeskInput } from "@/lib/desk/engine";

/** The checker, off the page's main thread. It has no access to the network and keeps nothing between messages. */
export type DeskJob = { kind: "check" | "plane"; input: DeskInput };

self.addEventListener("message", (e: MessageEvent<DeskJob>) => {
  const { kind, input } = e.data;
  try {
    self.postMessage({ ok: true, result: kind === "check" ? runDesk(input) : runDeskPlane(input) });
  } catch (error) {
    self.postMessage({ ok: false, error: error instanceof Error ? error.message : String(error) });
  }
});
