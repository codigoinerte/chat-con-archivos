import { FolderOpen, History, Sparkles } from "lucide-react";
import { AccountMenu } from "@/components/layout/AccountMenu";
import { Button } from "@/components/ui/button";
import type { View } from "@/components/layout/Sidebar";

interface Props {
  view: View;
  onHistory: () => void;
}

const TITLES: Record<View, string> = { chat: "Asistente", files: "Mis archivos" };

export function Topbar({ view, onHistory }: Props) {
  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b pr-1.5 pl-3 sm:h-14 sm:px-5">
      <div className="flex min-w-0 items-center gap-2 text-sm font-medium">
        {view === "chat" ? <Sparkles className="size-4" /> : <FolderOpen className="size-4" />}
        <span className="truncate">{TITLES[view]}</span>
      </div>

      <div className="flex min-w-0 items-center gap-2">
        <Button variant="outline" size="sm" onClick={onHistory} className="hidden sm:inline-flex">
          <History /> Historial
        </Button>
        <div className="sm:hidden">
          <AccountMenu side="bottom" align="end" />
        </div>
      </div>
    </header>
  );
}
