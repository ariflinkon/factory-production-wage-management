import type { Tx } from "@k/db";
import { DEFAULT_LAW, dhaka, type LawSettings } from "@k/core";
import { db } from "./db.ts";
import { TEMPLATES, type Template } from "./templates.ts";

export async function templateOf(kind: string): Promise<Template> {
  const t = await db.platform.factoryTemplate.findUnique({ where: { kind } });
  return (t?.data as unknown as Template) ?? TEMPLATES[kind]?.data ?? TEMPLATES.sewing!.data;
}
export async function addTemplate(tx: Tx, t: Template) {
  const steps = new Map<string, string>();
  for (const [i, [name, nameEn]] of t.steps.entries()) steps.set(name, (await tx.step.create({ data: { name, nameEn, sort: i, isSample: true } as any })).id);
  for (const [i, p] of t.products.entries()) {
    const made = await tx.product.create({ data: { name: p.name, nameEn: p.nameEn, unit: t.unit, sizes: p.sizes ?? [], isSample: true, sort: i } as any });
    await tx.productStep.createMany({ data: p.steps.map((s, seq) => ({ productId: made.id, stepId: steps.get(s)!, seq })) as any });
  }
}
/** নতুন কারখানা: মালিক, ক্যাশ, শিফট ও টেমপ্লেট। একই মালিক দুবার পাঠালে আগেরটিই ফেরত। */
export async function createFactory(o: { ownerExternalId: string; owner: { id: string; name: string }; name: string; kind: string; isDemo?: boolean; parentId?: string; noTemplate?: boolean }) {
  const old = await db.platform.factory.findUnique({ where: { ownerExternalId: o.ownerExternalId } });
  if (old) return old;
  const f = await db.platform.factory.create({ data: { ownerExternalId: o.ownerExternalId, name: o.name.trim(), kind: o.kind, isDemo: !!o.isDemo, parentId: o.parentId, settings: { access: {}, wage: {}, law: {} } } });
  const t = await templateOf(o.kind);
  await db.tenant(f.id, async (tx) => {
    await tx.member.create({ data: { name: o.owner.name, role: "owner", ownerId: o.owner.id } as any });
    await tx.account.create({ data: { name: "হাতে নগদ", kind: "cash" } as any });
    await tx.warehouse.create({ data: { name: "মূল গুদাম" } as any });
    await tx.shift.create({ data: { name: "দিনের শিফট", start: "08:00", end: "17:00", breakMin: 60 } as any });
    if (!o.noTemplate) await addTemplate(tx, t);
  });
  return f;
}
export interface WageSettings { weekStart: number; weekly: number[]; absenceBase: "basic" | "gross"; faultPay: boolean; repairPay: "none" | "rate" | "repairer"; idlePaisaPerHour: number; idlePay: boolean; cashRound: "exact" | "taka" | "five"; mfsChargeBy: "factory" | "worker"; mfsChargeBp: number; attendanceBonus: number; attendanceBonusMaxAbsent: number; spikePct: number; managerApproval: boolean; managerAdvanceLimit: number; lateGraceMin: number; vatBp: number; vatOn: boolean; overheadBy: "wage" | "piece" | "machine"; hidePushAmount: boolean; quietFrom: string; quietTo: string; retentionYears: number }
export const WAGE_DEFAULTS: WageSettings = { weekStart: 6, weekly: [5], absenceBase: "basic", faultPay: false, repairPay: "none", idlePaisaPerHour: 0, idlePay: false, cashRound: "exact", mfsChargeBy: "factory", mfsChargeBp: 0, attendanceBonus: 0, attendanceBonusMaxAbsent: 0, spikePct: 150, managerApproval: false, managerAdvanceLimit: 200_000, lateGraceMin: 10, vatBp: 0, vatOn: false, overheadBy: "wage", hidePushAmount: true, quietFrom: "22:00", quietTo: "07:00", retentionYears: 6 };
/** অ্যাডমিনের তারিখসহ ডিফল্ট, তার ওপর কারখানার বদল */
export async function settingsOf(tx: Tx, factoryId: string, date = dhaka(Date.now()).date): Promise<{ wage: WageSettings; law: LawSettings; raw: any }> {
  const f = await tx.factory.findUniqueOrThrow({ where: { id: factoryId }, select: { settings: true } });
  const v = await tx.lawVersion.findFirst({ where: { from: { lte: date } }, orderBy: [{ from: "desc" }, { createdAt: "desc" }] });
  const s = f.settings as any;
  return { raw: s, wage: { ...WAGE_DEFAULTS, ...s.wage }, law: { ...DEFAULT_LAW, ...(v?.data as object), ...s.law } };
}
