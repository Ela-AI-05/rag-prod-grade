import { cn } from "@/lib/utils";
import { BrainCircuit, MessageSquare, Settings } from "lucide-react";

export type Tab = "chat" | "admin";

interface NavbarProps {
  activeTab: Tab;
  onTabChange: (tab: Tab) => void;
}

export function Navbar({ activeTab, onTabChange }: NavbarProps) {
  return (
    <header className="flex items-center justify-between border-b border-border px-4 py-3 md:px-6">
      <div className="flex items-center gap-2.5">
        <BrainCircuit className="h-7 w-7 text-accent" />
        <h1 className="text-lg font-bold tracking-tight text-text-primary md:text-xl">
          Uplynk <span className="text-accent">RAG</span>
        </h1>
      </div>

      <nav className="flex gap-1 rounded-lg bg-bg-card p-1">
        <button
          onClick={() => onTabChange("chat")}
          className={cn(
            "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
            activeTab === "chat"
              ? "bg-accent text-white"
              : "text-text-secondary hover:text-text-primary"
          )}
        >
          <MessageSquare className="h-4 w-4" />
          <span className="hidden sm:inline">Chat</span>
        </button>
        <button
          onClick={() => onTabChange("admin")}
          className={cn(
            "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
            activeTab === "admin"
              ? "bg-accent text-white"
              : "text-text-secondary hover:text-text-primary"
          )}
        >
          <Settings className="h-4 w-4" />
          <span className="hidden sm:inline">Admin</span>
        </button>
      </nav>
    </header>
  );
}
