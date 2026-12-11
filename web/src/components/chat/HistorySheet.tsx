import { MessageSquare, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { relativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Chat } from "@/types";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  chats: Chat[];
  currentId: string | null;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onClear: () => void;
}

export function HistorySheet({ open, onOpenChange, chats, currentId, onOpen, onDelete, onClear }: Props) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-[min(360px,92vw)] gap-0 sm:max-w-[360px]">
        <SheetHeader>
          <SheetTitle>Historial</SheetTitle>
          <SheetDescription>Se guarda solo en este navegador.</SheetDescription>
        </SheetHeader>

        <div className="flex-1 space-y-1 overflow-y-auto px-3 pb-3">
          {chats.length === 0 && <p className="px-2 py-8 text-center text-sm text-muted-foreground">Aún no tienes conversaciones.</p>}
          {chats.map((c) => (
            <div
              key={c.id}
              className={cn(
                "group flex items-center gap-2 rounded-lg px-2 py-2 transition-colors hover:bg-accent",
                c.id === currentId && "bg-accent",
              )}
            >
              <button
                type="button"
                onClick={() => {
                  onOpen(c.id);
                  onOpenChange(false);
                }}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
              >
                <MessageSquare className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0">
                  <span className="block truncate text-sm">{c.title}</span>
                  <span className="block text-xs text-muted-foreground">{relativeTime(c.updatedAt)}</span>
                </span>
              </button>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={`Eliminar «${c.title}»`}
                onClick={() => onDelete(c.id)}
                className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
              >
                <Trash2 />
              </Button>
            </div>
          ))}
        </div>

        {chats.length > 0 && (
          <div className="border-t p-3">
            <Button variant="outline" size="sm" className="w-full" onClick={onClear}>
              <Trash2 /> Borrar todo el historial
            </Button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
