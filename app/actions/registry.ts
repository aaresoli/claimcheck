"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { DateWindow, SourceStatus } from "@/lib/domain/schemas";
import { staticRegistry, getOwner } from "@/lib/domain/registry";
import { logActivity, resetState, updateState } from "@/lib/runtime/store";
import { addBusinessHours, autoEscalate, demoNow } from "@/lib/runtime/sla";

/** Demo editing of the registry. Writes runtime overrides to /.runtime — never to /data. */

const OverrideInput = z.object({
  sourceId: z.string(),
  status: SourceStatus,
  publishWindow: DateWindow,
  bookingWindow: DateWindow.nullable(),
  stayWindow: DateWindow.nullable(),
  note: z.string().max(500),
  by: z.string().max(120).default("Demo editor"),
});

export async function saveOverrideAction(input: unknown): Promise<{ ok: true }> {
  const o = OverrideInput.parse(input);
  const base = staticRegistry.sources.find((s) => s.id === o.sourceId);
  if (!base) throw new Error("Unknown source");
  await updateState((state) => {
    state.overrides[o.sourceId] = {
      status: o.status,
      publishWindow: o.publishWindow,
      bookingWindow: base.bookingWindow ? (o.bookingWindow ?? base.bookingWindow) : undefined,
      stayWindow: base.stayWindow ? (o.stayWindow ?? base.stayWindow) : undefined,
      note: o.note || "Edited in the authority registry (demo)",
      updatedAt: new Date().toISOString(),
      by: o.by,
    };
    logActivity(state, "override", `${o.by} edited ${o.sourceId}: status ${o.status}`);
  });
  revalidatePath("/sources");
  return { ok: true };
}

export async function clearOverrideAction(sourceId: unknown): Promise<{ ok: true }> {
  const id = z.string().parse(sourceId);
  await updateState((state) => {
    delete state.overrides[id];
    logActivity(state, "override", `Override cleared for ${id}`);
  });
  revalidatePath("/sources");
  return { ok: true };
}

const ResolveInput = z.object({
  ticketId: z.string(),
  note: z.string().trim().min(1).max(2000),
  approveSourceId: z.string().nullable(),
  by: z.string().max(120),
});

/** Owner resolves a ticket; optionally approves a draft source (the closed loop: re-check then passes). */
export async function resolveTicketAction(input: unknown): Promise<{ ok: true }> {
  const r = ResolveInput.parse(input);
  await updateState((state) => {
    const t = state.tickets.find((x) => x.id === r.ticketId);
    if (!t) throw new Error("Unknown ticket");
    const owner = getOwner(t.ownerId);
    const by = r.by || owner.role;
    if (r.approveSourceId) {
      const base = staticRegistry.sources.find((s) => s.id === r.approveSourceId);
      if (!base || !t.sourceIds.includes(base.id)) throw new Error("Source is not part of this ticket");
      if (base.ownerId !== t.ownerId) throw new Error("Only the source's owner can approve it");
      state.overrides[base.id] = {
        ...state.overrides[base.id],
        status: "approved",
        note: `Approved by ${owner.role} via ticket ${t.id}: ${r.note}`,
        updatedAt: new Date().toISOString(),
        by,
      };
      logActivity(state, "override", `${owner.role} approved ${base.id} ("${base.title}")`);
    }
    t.status = "resolved";
    t.resolution = {
      note: r.note,
      action: r.approveSourceId ? "approved_source" : "none",
      sourceId: r.approveSourceId ?? undefined,
      at: new Date().toISOString(),
      by,
    };
    logActivity(state, "resolution", `${owner.role} resolved ${t.id}: ${r.note}`);
  });
  revalidatePath("/inbox");
  revalidatePath("/sources");
  return { ok: true };
}

/** Demo: move the clock forward by 24 business hours; open tickets past their SLA are auto-escalated (F10). */
export async function simulateTimeAction(): Promise<{ ok: true; escalated: number }> {
  const escalated = await updateState((state) => {
    const from = demoNow(state);
    const to = addBusinessHours(from, 24);
    state.clockOffsetMs += to - from;
    logActivity(state, "clock", `Demo clock moved forward 24 business hours (${Math.round((to - from) / 3_600_000)} clock hours)`);
    const done = autoEscalate(state, to, staticRegistry.owners);
    for (const e of done) logActivity(state, "sla", `SLA passed for ${e.id}: auto-escalated to ${e.escalation!.to}`);
    return done.length;
  });
  revalidatePath("/inbox");
  return { ok: true, escalated };
}

export async function resetDemoAction(): Promise<{ ok: true }> {
  resetState();
  revalidatePath("/", "layout");
  return { ok: true };
}
