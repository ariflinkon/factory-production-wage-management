"use client";
import { Banknote, BarChart3, BookOpenCheck, Boxes, Building2, CalendarDays, ClipboardList, Coins, Factory, FileClock, FileText, HandCoins, HardHat, Home, KanbanSquare, MessageSquareWarning, Package, PackageCheck, Ruler, Settings, ShieldCheck, ShoppingCart, Smartphone, Tags, Truck, Users, Wallet, Wrench, Calculator, Tv, Sparkles } from "lucide-react";
import { t } from "@k/ui";
import type { Me } from "./hooks";
export interface NavItem { href: string; label: () => string; icon: typeof Home; perm?: string | string[]; module?: string; group: "daily" | "make" | "money" | "manage"; only?: "web" }
/** পূর্ণ মোডে একটি একটি করে চালু করা যায় এমন অংশ */
export const MODULES: { key: string; label: () => string; about: () => string; feature?: string }[] = [
  { key: "orders", label: () => t("অর্ডার", "Orders"), about: () => t("ক্রেতা, পরিমাণ, ডেলিভারির তারিখ ও দেরির ঝুঁকি", "Buyers, quantities, delivery dates and delay risk"), feature: "production" },
  { key: "production", label: () => t("লট ও উৎপাদন বোর্ড", "Lots and board"), about: () => t("কোন লট কোন ধাপে, কতক্ষণ আটকে", "Which lot is at which step and for how long"), feature: "production" },
  { key: "stock", label: () => t("কাঁচামাল", "Materials"), about: () => t("ক্রয়, মাল দেওয়া, ফেরত ও কম মালের খবর", "Buying, issuing, returns and low stock"), feature: "production" },
  { key: "sub", label: () => t("বাইরের কারিগর", "Subcontract"), about: () => t("বাইরে পাঠানো কাজ, ঘাটতি ও বকেয়া", "Work sent out, shortages and dues"), feature: "production" },
  { key: "quality", label: () => t("মান যাচাই", "Quality"), about: () => t("কেন ও কোথায় বাতিল হচ্ছে", "Why and where pieces are rejected"), feature: "production" },
  { key: "machines", label: () => t("মেশিন ও লোডশেডিং", "Machines"), about: () => t("সার্ভিস, নষ্ট, বন্ধ সময় ও জেনারেটরের তেল", "Service, breakdowns, downtime and fuel"), feature: "production" },
  { key: "costing", label: () => t("পিসের খরচ ও দাম", "Costing"), about: () => t("এক পিসে খরচ কত, কত দামে বেচবেন", "Cost of one piece and what to charge"), feature: "costing" },
  { key: "sales", label: () => t("বিক্রি ও বকেয়া", "Sales"), about: () => t("চালান, বিল ও ক্রেতার কাছে পাওনা", "Challans, bills and money owed"), feature: "costing" },
  { key: "cash", label: () => t("ক্যাশ ও খরচ", "Cash and expenses"), about: () => t("ক্যাশ, ব্যাংক, চেক ও দৈনিক মেলানো", "Cash, bank, cheques and daily count"), feature: "costing" },
  { key: "units", label: () => t("একাধিক ইউনিট", "Several units"), about: () => t("ইউনিট, বদলি ও ইউনিটের হিসাব", "Units, transfers and results by unit"), feature: "units" },
];
/** বানানো শেষ এমন অংশ; মেনু ও সেটিংস শুধু এগুলোই দেখায় */
export const READY = new Set<string>(["orders", "production", "stock", "sub", "quality", "machines", "costing", "sales", "cash", "units", "ai"]);
export const NAV: NavItem[] = [
  { href: "/", label: () => t("হোম", "Home"), icon: Home, group: "daily" },
  { href: "/attendance", label: () => t("হাজিরা", "Attendance"), icon: BookOpenCheck, perm: "attendance.read", group: "daily" },
  { href: "/work", label: () => t("কাজ", "Work"), icon: ClipboardList, perm: "work.read", group: "daily" },
  { href: "/workers", label: () => t("শ্রমিক", "Workers"), icon: Users, perm: "worker.read", group: "daily" },
  { href: "/advances", label: () => t("অগ্রিম", "Advances"), icon: HandCoins, perm: "advance.request", group: "daily" },
  { href: "/wages", label: () => t("মজুরি", "Wages"), icon: Banknote, perm: "wage.read", group: "daily" },
  { href: "/leaves", label: () => t("ছুটি", "Leave"), icon: CalendarDays, perm: "worker.read", group: "daily" },
  { href: "/disputes", label: () => t("শ্রমিকের অভিযোগ", "Worker complaints"), icon: MessageSquareWarning, perm: "work.review", group: "daily" },
  { href: "/orders", label: () => t("অর্ডার", "Orders"), icon: ShoppingCart, perm: "production.read", module: "orders", group: "make" },
  { href: "/board", label: () => t("উৎপাদন বোর্ড", "Production board"), icon: KanbanSquare, perm: "production.read", module: "production", group: "make" },
  { href: "/materials", label: () => t("কাঁচামাল", "Materials"), icon: Boxes, perm: "stock.request", module: "stock", group: "make" },
  { href: "/subcontract", label: () => t("বাইরের কারিগর", "Subcontract"), icon: Truck, perm: "production.write", module: "sub", group: "make" },
  { href: "/quality", label: () => t("মান যাচাই", "Quality"), icon: PackageCheck, perm: "work.approve", module: "quality", group: "make" },
  { href: "/machines", label: () => t("মেশিন", "Machines"), icon: Wrench, perm: "work.approve", module: "machines", group: "make" },
  { href: "/costing", label: () => t("পিসের খরচ", "Cost per piece"), icon: Calculator, perm: "profit.read", module: "costing", group: "money" },
  { href: "/quotes", label: () => t("দাম হিসাব", "Price quote"), icon: Tags, perm: "profit.read", module: "costing", group: "money" },
  { href: "/sales", label: () => t("বিক্রি ও বকেয়া", "Sales and dues"), icon: Package, perm: "sales.read", module: "sales", group: "money" },
  { href: "/cash", label: () => t("ক্যাশ ও খরচ", "Cash and expenses"), icon: Wallet, perm: "cash.read", module: "cash", group: "money" },
  { href: "/reports", label: () => t("রিপোর্ট", "Reports"), icon: BarChart3, perm: ["wage.read", "sales.read"], group: "money" },
  { href: "/rates", label: () => t("রেট কার্ড", "Rate card"), icon: Coins, perm: "rate.read", group: "manage" },
  { href: "/products", label: () => t("পণ্য ও ধাপ", "Products and steps"), icon: Ruler, perm: "production.write", group: "manage" },
  { href: "/units", label: () => t("ইউনিট", "Units"), icon: Building2, perm: "settings.write", module: "units", group: "manage" },
  { href: "/staff", label: () => t("কর্মচারী ও ফোন", "Staff and phones"), icon: Smartphone, perm: "staff.write", group: "manage" },
  { href: "/registers", label: () => t("রেজিস্টার", "Registers"), icon: FileText, perm: "wage.read", group: "manage" },
  { href: "/audit", label: () => t("কে কী বদলেছে", "Change log"), icon: FileClock, perm: "audit.read", group: "manage" },
  { href: "/tv-setup", label: () => t("ফ্লোরের TV", "Floor TV"), icon: Tv, perm: "settings.write", module: "production", group: "manage", only: "web" },
  { href: "/ai", label: () => t("খাতার ছবি ও ভয়েস", "Photo and voice entry"), icon: Sparkles, perm: "work.write", module: "ai", group: "daily" },
  { href: "/package", label: () => t("প্যাকেজ", "Package"), icon: ShieldCheck, perm: "settings.write", group: "manage", only: "web" },
  { href: "/settings", label: () => t("সেটিংস", "Settings"), icon: Settings, perm: "settings.write", group: "manage" },
];
export const GROUPS = { daily: () => t("প্রতিদিন", "Every day"), make: () => t("উৎপাদন", "Production"), money: () => t("টাকা", "Money"), manage: () => t("সাজানো", "Setup") };
export const moduleOn = (m: Me, k: string) => (!READY.has(k) ? false : k === "ai" ? !!m.ai : m.factory.mode === "full" && m.factory.modules.includes(k) && (() => { const f = MODULES.find((x) => x.key === k)?.feature; return !f || m.package.features.includes(f); })());
export const allowed = (m: Me, i: NavItem) => (!i.perm || [i.perm].flat().some((p) => m.me.perms.includes(p))) && (!i.module || moduleOn(m, i.module)) && (!i.only || i.only === m.me.client);
export { Factory, HardHat };
