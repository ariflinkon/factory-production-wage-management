"use client";
import { Languages as Icon } from "lucide-react";
import { getLang } from "@k/ui";
export * from "@k/ui";
export const Languages = ({ onClick }: { onClick: () => void }) => <button type="button" className="btn plain" onClick={onClick}><Icon size={18} />{getLang() === "bn" ? "English" : "বাংলা"}</button>;
