import type { ReactNode } from "react";
import type { Metadata, Viewport } from "next";
import "@fontsource-variable/anek-bangla/wght.css";
import "@k/ui/tokens.css";
import "@k/ui/ui.css";
import "./app.css";
import { Boot } from "@/lib/boot";
export const metadata: Metadata = { title: "কারখানার উৎপাদন ও মজুরি সিস্টেম", description: "ছোট কারখানার হাজিরা, কাজ, অগ্রিম ও মজুরির হিসাব", formatDetection: { telephone: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#263340", viewportFit: "cover" };
export default function Root({ children }: { children: ReactNode }) { return <html lang="bn"><body><Boot>{children}</Boot></body></html>; }
