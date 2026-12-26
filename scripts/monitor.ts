import { updateState } from "@/lib/runtime/store";
import { recordMonitoringRun } from "@/lib/review/monitor";

async function main() {
  // On the sample-data clock (see lib/runtime/clock.ts); a separate process, so it starts on the anchor date today.
  const res = await updateState((state) => recordMonitoringRun(state, "Scheduled", { quiet: true }));

  console.log(`ClaimCheck monitoring run: ${res.run.at.slice(0, 10)}`);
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
