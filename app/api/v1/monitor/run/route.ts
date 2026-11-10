import { apiOk, guardApi } from "@/lib/api/http";
import { effectiveRegistry, logActivity, updateState } from "@/lib/runtime/store";
import { runMonitoring } from "@/lib/review/monitor";
import { demoIso } from "@/lib/runtime/clock";

export const dynamic = "force-dynamic";

/**
 * POST /api/v1/monitor/run — run scheduled monitoring on approved emails.
 * Guarded with API authentication and rate limiting like the other v1 routes.
 * Returns the run summary and any new alerts raised.
 */
export async function POST(req: Request) {
  const guard = guardApi(req, { auth: true, rateLimit: true });
  if (!guard.ok) return guard.response;

  const summary = await updateState((state) => {
    const nowIso = demoIso(state);
    const today = nowIso.slice(0, 10);
    const registry = effectiveRegistry(state);
    const res = runMonitoring(state, registry, today, nowIso);
    state.alerts = res.alerts;
    state.monitorRuns = [res.run, ...(state.monitorRuns ?? [])].slice(0, 20);
    logActivity(
      state,
      "monitoring",
      `API triggered monitoring: ${res.emailsChecked} email(s) checked, ${res.newAlerts.length} new alert(s)`,
    );
    return {
      ok: true,
      run: res.run,
      emailsChecked: res.emailsChecked,
      newAlerts: res.newAlerts.length,
      alerts: res.newAlerts,
    };
  });

  return guard.wrap(apiOk(summary));
}
