declare global {
  var __claimcheck_monitor_timer__: NodeJS.Timeout | undefined;
}

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const rawInterval = process.env.CLAIMCHECK_MONITOR_INTERVAL_MIN;
    if (!rawInterval) return;
    const intervalMin = Number.parseFloat(rawInterval);
    if (Number.isNaN(intervalMin) || intervalMin <= 0) return;

    // Guard against double registration
    if (globalThis.__claimcheck_monitor_timer__) {
      return;
    }

    const intervalMs = Math.round(intervalMin * 60 * 1000);
    const { updateState } = await import("@/lib/runtime/store");
    const { recordMonitoringRun } = await import("@/lib/review/monitor");

    const timer = setInterval(async () => {
      try {
        await updateState((state) => {
          recordMonitoringRun(state, "Scheduled", { quiet: true });
        });
      } catch (err) {
        console.error("In-process scheduled monitoring timer error:", err);
      }
    }, intervalMs);

    globalThis.__claimcheck_monitor_timer__ = timer;

    if (typeof timer.unref === "function") {
      timer.unref();
    }
  }
}
