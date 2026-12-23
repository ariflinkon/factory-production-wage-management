export const ROLES = ["owner", "manager", "supervisor", "accountant", "storekeeper"] as const;
export type Role = (typeof ROLES)[number];
export type Scope = "all" | "team";
/** ৬ নম্বর অংশের ছক। true = সব, "team" = নিজের দল, "opt" = মালিক চালু করলে */
const M = {
  "attendance.write": { owner: true, manager: true, supervisor: "team" },
  "attendance.read": { owner: true, manager: true, supervisor: "team", accountant: true },
  "work.write": { owner: true, manager: true, supervisor: "team" },
  "work.read": { owner: true, manager: true, supervisor: "team", accountant: true },
  "work.approve": { owner: true, manager: true, supervisor: "team" },
  "work.review": { owner: true, manager: true },
  "rate.write": { owner: true },
  "rate.propose": { owner: true, manager: true },
  "rate.read": { owner: true, manager: true, accountant: true },
  "wage.approve": { owner: true },
  "wage.check": { owner: true, manager: true },
  "wage.make": { owner: true, accountant: true },
  "wage.pay": { owner: true, accountant: true },
  "wage.read": { owner: true, manager: true, accountant: true },
  "advance.approve": { owner: true },
  "advance.limited": { owner: true, manager: true },
  "advance.record": { owner: true, manager: true, accountant: true },
  "advance.request": { owner: true, manager: true, supervisor: "team", accountant: true },
  "advance.read": { owner: true, manager: true, accountant: true },
  "stock.write": { owner: true, manager: true, storekeeper: true },
  "stock.request": { owner: true, manager: true, supervisor: true, storekeeper: true },
  "stock.read": { owner: true, manager: true, accountant: true, storekeeper: true },
  "stock.price": { owner: true, manager: true, accountant: true },
  "profit.read": { owner: true, manager: "opt", accountant: "opt" },
  "private.read": { owner: true, manager: "opt" },
  "photo.read": { owner: true, manager: "opt", supervisor: "team" },
  "paynumber.read": { owner: true, manager: "opt", accountant: true },
  "worker.write": { owner: true, manager: true },
  "worker.read": { owner: true, manager: true, supervisor: "team", accountant: true },
  "production.write": { owner: true, manager: true },
  "production.read": { owner: true, manager: true, supervisor: true, accountant: true, storekeeper: true },
  "sales.write": { owner: true, manager: true, accountant: true },
  "sales.read": { owner: true, manager: true, accountant: true },
  "cash.write": { owner: true, accountant: true },
  "cash.read": { owner: true, accountant: true },
  "leave.reason": { owner: true, manager: true },
  "leave.write": { owner: true, manager: true },
  "settings.write": { owner: true },
  "staff.write": { owner: true },
  "audit.read": { owner: true },
  "export.all": { owner: true },
} as const;
export type Perm = keyof typeof M;
export type Options = Partial<Record<"manager.profit" | "manager.private" | "accountant.profit", boolean>>;
export function scopeOf(role: Role, perm: Perm, opt: Options = {}): Scope | null {
  const v = (M[perm] as Partial<Record<Role, true | "team" | "opt">>)[role];
  if (!v) return null;
  if (v === "team") return "team";
  if (v === "opt") return opt[`${role}.${perm === "profit.read" ? "profit" : "private"}` as keyof Options] ? "all" : null;
  return "all";
}
export const can = (role: Role, perm: Perm, opt: Options = {}) => scopeOf(role, perm, opt) !== null;
export const PERMS = Object.keys(M) as Perm[];
