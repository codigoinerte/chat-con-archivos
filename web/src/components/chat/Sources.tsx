import { useState } from "react";
import { ChevronDown, FileText } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Source } from "@/types";

export function Sources({ sources }: { sources: Source[] }) {
  const [open, setOpen] = useState(false);
  if (sources.length === 0) return null;

  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex items-center gap-1.5 rounded-full border bg-white px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent"
      >
        Fuentes ({sources.length})
        <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <ol className="mt-2 space-y-2">
          {sources.map((s, i) => (
            <li key={s.id} className="animate-rise rounded-xl border bg-neutral-50/70 p-3 text-sm">
              <div className="flex items-start gap-2">
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md bg-white text-[11px] font-semibold ring-1 ring-border">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-medium">
                    <FileText className="size-3.5 text-indigo-500" />
                    {s.article && <span>{s.article}</span>}
                    <span className="max-w-full truncate text-muted-foreground">{s.document}</span>
                    {s.page && <span className="text-muted-foreground">pág. {s.page}</span>}
                    <span className="ml-auto tabular-nums text-muted-foreground">{Math.round(s.score * 100)}% similitud</span>
                  </div>
                  <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-muted-foreground">{s.preview}…</p>
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
