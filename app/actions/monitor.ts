"use server";

import { z } from "zod";
import { currentPersona } from "@/lib/auth/session";
import { can, PermissionDeniedError } from "@/lib/auth/permissions";
import { effectiveRegistry, logActivity, updateState } from "@/lib/runtime/store";
import { demoNow } from "@/lib/runtime/sla";
import { runMonitoring } from "@/lib/review/monitor";
import type { MonitoringAlert, MonitorRun } from "@/lib/runtime/types";

const RunMonitoringInput = z.object({}).optional();

export async function runMonitoringAction(input?: unknown): Promise<{
  ok: true;
  run: MonitorRun;
  newAlerts: MonitoringAlert[];
}> {
  RunMonitoringInput.parse(input ?? {});
  const persona = await currentPersona();
  const perm = can(persona, "runMonitoring");
  if (!perm.ok) {
    throw new PermissionDeniedError(perm.reason, perm.requiredRole, perm.suggestPersonaId);
  }

  return updateState((state) => {
    const now = demoNow(state);
    const today = new Date(now).toISOString().slice(0, 10);
    const nowIso = new Date(now).toISOString();
    const registry = effectiveRegistry(state);
    const res = runMonitoring(state, registry, today, nowIso);

    state.alerts = res.alerts;
    state.monitorRuns = [res.run, ...(state.monitorRuns ?? [])].slice(0, 20);

    logActivity(
      state,
      "monitoring",
      `${persona.label} ran monitoring: ${res.emailsChecked} email(s) checked, ${res.newAlerts.length} new alert(s)`,
    );

    return {
      ok: true,
      run: res.run,
      newAlerts: res.newAlerts,
    };
  });
}

const AcknowledgeAlertInput = z.object({
  alertId: z.string().min(1),
});

export async function acknowledgeAlertAction(input: unknown): Promise<{
  ok: true;
  alert: MonitoringAlert;
}> {
  const { alertId } = AcknowledgeAlertInput.parse(input);
  const persona = await currentPersona();

  return updateState((state) => {
    const alert = (state.alerts ?? []).find((a) => a.id === alertId);
    if (!alert) {
      throw new Error(`Alert ${alertId} not found`);
    }

    const perm = can(persona, "acknowledgeAlert", { alert });
    if (!perm.ok) {
      throw new PermissionDeniedError(perm.reason, perm.requiredRole, perm.suggestPersonaId);
    }

    alert.status = "acknowledged";
    alert.acknowledgedAt = new Date(demoNow(state)).toISOString();
    alert.acknowledgedBy = { personaId: persona.id, label: persona.label };

    logActivity(
      state,
      "monitoring",
      `${persona.label} acknowledged ${alert.kind} alert for "${alert.subject}": ${alert.detail}`,
    );

    return { ok: true, alert };
  });
}
