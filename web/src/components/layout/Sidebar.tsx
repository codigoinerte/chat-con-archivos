import { FolderOpen, History, MessageSquarePlus, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AccountMenu } from "@/components/layout/AccountMenu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export type View = "chat" | "files";

interface Props {
  view: View;
  onView: (v: View) => void;
  onNewChat: () => void;
  onHistory: () => void;
  fileCount: number;
}

function RailButton({
  label,
  active,
  onClick,
  children,
  badge,
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
  badge?: number;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={label}
          aria-current={active ? "page" : undefined}
          onClick={onClick}
          className={cn(
            "relative size-10 rounded-xl text-muted-foreground",
            active && "border bg-white text-foreground shadow-xs hover:bg-white",
          )}
        >
          {children}
          {!!badge && (
            <span className="absolute -top-1 -right-1 flex size-4 items-center justify-center rounded-full bg-indigo-500 text-[10px] font-semibold text-white">
              {badge}
            </span>
          )}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

/** Barra lateral de íconos, como en el diseño de referencia (solo escritorio; en móvil se usa BottomNav). */
export function Sidebar({ view, onView, onNewChat, onHistory, fileCount }: Props) {
  return (
    <aside className="hidden w-[72px] shrink-0 flex-col items-center gap-2 py-4 sm:flex">
      <div className="mb-2 flex size-10 items-center justify-center rounded-xl bg-neutral-900 text-white shadow-sm">
        <Sparkles className="size-5" />
      </div>
      <div className="my-1 h-px w-8 bg-border" />

      <RailButton label="Nuevo chat" onClick={onNewChat}>
        <MessageSquarePlus className="size-[18px]" />
      </RailButton>
      <RailButton label="Asistente" active={view === "chat"} onClick={() => onView("chat")}>
        <Sparkles className="size-[18px]" />
      </RailButton>
      <RailButton label="Mis archivos" active={view === "files"} onClick={() => onView("files")} badge={fileCount}>
        <FolderOpen className="size-[18px]" />
      </RailButton>
      <RailButton label="Historial" onClick={onHistory}>
        <History className="size-[18px]" />
      </RailButton>

      <div className="mt-auto flex flex-col items-center gap-2">
        <div className="h-px w-8 bg-border" />
        <AccountMenu side="right" align="end" />
      </div>
    </aside>
  );
}

function NavItem({
  label,
  active,
  onClick,
  badge,
  children,
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  badge?: number;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium text-muted-foreground transition-colors active:bg-accent",
        active && "text-foreground",
      )}
    >
      <span className={cn("relative flex h-7 w-12 items-center justify-center rounded-full transition-colors", active && "bg-neutral-100")}>
        {children}
        {!!badge && (
          <span className="absolute top-0 right-1 flex size-4 items-center justify-center rounded-full bg-indigo-500 text-[10px] font-semibold text-white">
            {badge}
          </span>
        )}
      </span>
      {label}
    </button>
  );
}

/** Navegación inferior para pantallas pequeñas (reemplaza a la barra lateral). */
export function BottomNav({ view, onView, onNewChat, onHistory, fileCount }: Props) {
  return (
    <nav
      aria-label="Navegación principal"
      className="flex shrink-0 items-stretch gap-1 rounded-2xl border bg-white px-1 py-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] shadow-sm sm:hidden"
    >
      <NavItem label="Nuevo" onClick={onNewChat}>
        <MessageSquarePlus className="size-[18px]" />
      </NavItem>
      <NavItem label="Asistente" active={view === "chat"} onClick={() => onView("chat")}>
        <Sparkles className="size-[18px]" />
      </NavItem>
      <NavItem label="Archivos" active={view === "files"} onClick={() => onView("files")} badge={fileCount}>
        <FolderOpen className="size-[18px]" />
      </NavItem>
      <NavItem label="Historial" onClick={onHistory}>
        <History className="size-[18px]" />
      </NavItem>
    </nav>
  );
}
