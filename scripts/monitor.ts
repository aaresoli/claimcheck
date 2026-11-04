import { effectiveRegistry, readState, updateState } from "@/lib/runtime/store";
import { runMonitoring } from "@/lib/review/monitor";

async function main() {
  const state = readState();
  const registry = effectiveRegistry(state);
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const nowIso = now.toISOString();

  const res = runMonitoring(state, registry, today, nowIso);

  await updateState((st) => {
    st.alerts = res.alerts;
    st.monitorRuns = [res.run, ...(st.monitorRuns ?? [])].slice(0, 20);
  });

  console.log(`ClaimCheck monitoring run: ${today}`);
  console.log(`Emails checked: ${res.emailsChecked}`);
  console.log(`New alerts:     ${res.newAlerts.length}`);
  if (res.newAlerts.length > 0) {
    console.log("\nNew Alerts:");
    for (const alert of res.newAlerts) {
      console.log(`  [${alert.kind.toUpperCase()}] ${alert.hotel} \u2014 ${alert.subject} (${alert.auditId})`);
      console.log(`    ${alert.detail}`);
      console.log(`    Owners: ${alert.owners.map((o) => o.role).join(", ")}`);
    }
  }
}

main().catch((err) => {
  console.error("Monitoring failed:", err);
  process.exit(1);
});
