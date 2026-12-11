import { useEffect, useState } from "react";
import { CalendarClock, ChevronRight, FileText, ListChecks, Loader2, RefreshCw, Sparkles, UploadCloud } from "lucide-react";
import { Orb } from "@/components/layout/Orb";
import { Button } from "@/components/ui/button";
import type { Suggested, SuggestionSet } from "@/lib/suggestions";
import { cn } from "@/lib/utils";

// Estilo de cada tarjeta por posición: ícono, color del cuadro y mancha difuminada
const STYLE = {
  files: [
    { icon: FileText, tint: "bg-violet-500", blob: "from-violet-300/60 to-indigo-200/30" },
    { icon: ListChecks, tint: "bg-blue-500", blob: "from-blue-300/60 to-sky-200/30" },
    { icon: CalendarClock, tint: "bg-teal-500", blob: "from-teal-300/60 to-emerald-200/30" },
  ],
} as const;

interface Props {
  suggestions: SuggestionSet;
  onPick: (question: string, fileId?: string) => void;
  onUpload: () => void;
}

export function EmptyState({ suggestions, onPick, onUpload }: Props) {
  const { actions, label, pending, needsFiles, processingName, failed } = suggestions;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col items-center px-4 pt-9 pb-2 sm:pt-12">
      <div className="relative">
        <div className="absolute inset-0 -m-3 rounded-full bg-indigo-100/70 sm:-m-4" />
        <div className="absolute inset-0 -m-6 rounded-full bg-indigo-50/60 sm:-m-8" />
        <Orb className="relative size-12 sm:size-16" float />
      </div>

      <h1 className="mt-6 text-center text-xl leading-snug font-medium tracking-tight sm:mt-8 sm:text-[26px]">
        ¡Hola! Soy tu asistente.
        <br />
        ¿En qué te puedo ayudar hoy?
      </h1>
      <p className="mt-2 text-center text-xs text-muted-foreground sm:mt-3 sm:text-sm">
        Sube tus archivos y pregúntame sobre su contenido.
      </p>

      <div className="mt-6 w-full sm:mt-10">
        <div className="mb-2 flex items-baseline justify-between gap-2 text-xs">
          <span className="font-medium">Acciones rápidas</span>
          {label && <span className="truncate text-muted-foreground">Basadas en {label}</span>}
        </div>

        {processingName ? (
          <div
            role="status"
            aria-live="polite"
            className="flex flex-col items-center gap-3 rounded-xl border bg-neutral-50/60 px-6 py-8 text-center"
          >
            <Loader2 className="size-6 animate-spin text-indigo-500" />
            <div className="shimmer-text max-w-full truncate text-sm font-medium">Procesando «{processingName}»…</div>
            <p className="max-w-sm text-xs text-muted-foreground">
              Estoy leyendo el archivo y preparando sugerencias. En unos segundos podrás preguntar sobre su contenido.
            </p>
          </div>
        ) : needsFiles ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border-2 border-dashed bg-neutral-50/60 px-6 py-8 text-center">
            <UploadCloud className="size-6 text-indigo-500" />
            <div className="text-sm font-medium">Sube un archivo para empezar</div>
            {failed && (
              <p role="alert" className="max-w-sm rounded-md bg-red-50 px-3 py-2 text-xs text-red-800">
                No pude procesar «{failed.filename}»: {failed.error}
              </p>
            )}
            <p className="max-w-sm text-xs text-muted-foreground">
              Sube un PDF, DOCX, TXT o MD y te propondré preguntas sobre su contenido.
            </p>
            <Button size="sm" onClick={onUpload}>
              <UploadCloud /> Subir archivo
            </Button>
          </div>
        ) : pending ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" role="status" aria-label="Preparando sugerencias">
            {[0, 1, 2].map((i) => (
              <div key={i} className={cn("h-[104px] rounded-xl border bg-white p-4", i > 0 && "hidden sm:block")}>
                <div className="shimmer-line size-8 rounded-lg" />
                <div className="shimmer-line mt-6 h-3 w-3/4 rounded-full" />
              </div>
            ))}
            <p className="shimmer-text text-xs font-medium sm:col-span-3">Preparando sugerencias a partir de tu archivo…</p>
          </div>
        ) : (
          <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden">
            {actions.map((a, i) => {
              const s = STYLE.files[i % 3];
              return (
                <button
                  key={a.question}
                  type="button"
                  onClick={() => onPick(a.question, a.fileId)}
                  className="group animate-rise relative flex min-h-[96px] w-[68%] shrink-0 snap-start flex-col overflow-hidden rounded-xl border bg-white p-3.5 text-left transition-all hover:-translate-y-0.5 hover:shadow-md sm:min-h-[112px] sm:w-auto sm:p-4"
                >
                  <div className={cn("pointer-events-none absolute -top-6 -right-6 size-24 rounded-full bg-gradient-to-br blur-xl", s.blob)} />
                  <div className={cn("relative flex size-8 items-center justify-center rounded-lg text-white", s.tint)}>
                    <s.icon className="size-4" />
                  </div>
                  <div className="relative mt-auto flex items-end justify-between gap-2 pt-4">
                    <span className="line-clamp-2 text-sm leading-tight font-medium">{a.title}</span>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

const pick3 = (pool: Suggested[]) => [...pool].sort(() => Math.random() - 0.5).slice(0, 3);

/** Fila inferior con ideas de preguntas; se regenera cuando cambian los archivos o con «Renovar». */
export function PromptChips({ suggestions, onPick }: { suggestions: SuggestionSet; onPick: (q: string, fileId?: string) => void }) {
  const { prompts } = suggestions;
  const poolKey = prompts.map((p) => `${p.fileId ?? ""}:${p.text}`).join("|");
  const [shown, setShown] = useState(() => pick3(prompts));
  useEffect(() => setShown(pick3(prompts)), [poolKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Nunca se dibuja una sugerencia que ya no esté en el conjunto vigente (p. ej. de un archivo recién eliminado),
  // ni siquiera durante el render previo a que se recalcule `shown`.
  const valid = new Set(poolKey.split("|"));
  const visible = shown.filter((p) => valid.has(`${p.fileId ?? ""}:${p.text}`));

  if (prompts.length === 0 || visible.length === 0) return null;
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-2 sm:pb-4">
      <div className="mb-2 flex items-center justify-between text-xs">
        <span className="font-medium">Preguntas sugeridas</span>
        {prompts.length > 3 && (
          <button
            type="button"
            onClick={() => setShown(pick3(prompts))}
            className="flex items-center gap-1 text-muted-foreground transition-colors hover:text-foreground"
          >
            <RefreshCw className="size-3" /> Renovar
          </button>
        )}
      </div>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden">
        {visible.map((p) => (
          <button
            key={`${p.fileId ?? ""}:${p.text}`}
            type="button"
            onClick={() => onPick(p.text, p.fileId)}
            title={p.text}
            className="animate-rise flex max-w-[78vw] shrink-0 items-center gap-1.5 rounded-full border bg-white px-3 py-1.5 text-xs transition-colors hover:bg-accent sm:max-w-none"
          >
            <Sparkles className="size-3 shrink-0 text-muted-foreground" />
            <span className="truncate sm:whitespace-normal">{p.text}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
