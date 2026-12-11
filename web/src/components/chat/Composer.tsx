import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent } from "react";
import { ArrowUp, Clock, Loader2, Paperclip, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useFiles, useTick } from "@/hooks/useFiles";
import { ACCEPTED_FILES, formatCountdown } from "@/lib/format";
import { cn } from "@/lib/utils";

interface Props {
  busy: boolean;
  onSend: (question: string) => void;
  onStop: () => void;
  onOpenFiles: () => void;
  /** Texto a poner en la caja (por ejemplo, al elegir una acción rápida). */
  prefill?: { text: string; nonce: number; fileId?: string } | null;
  placeholder?: string;
}

/** Cuántos archivos hay y cuánto falta para que venza el más próximo. */
function FilesChip({ onClick }: { onClick: () => void }) {
  const { files, serverNow } = useFiles();
  useTick();
  if (files.length === 0) return null;
  const nextExpiry = Math.min(...files.map((f) => new Date(f.expiresAt).getTime()));
  const remaining = nextExpiry - serverNow();
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-lg border bg-white px-2.5 text-xs font-medium shadow-xs transition-colors hover:bg-accent",
        remaining < 5 * 60_000 && "border-amber-300 text-amber-800",
      )}
    >
      <Paperclip className="size-3.5" />
      {files.length} {files.length === 1 ? "archivo" : "archivos"}
      <span className="flex items-center gap-1 tabular-nums text-muted-foreground">
        <Clock className="size-3" /> {formatCountdown(remaining)}
      </span>
    </button>
  );
}

export function Composer({ busy, onSend, onStop, onOpenFiles, prefill, placeholder }: Props) {
  const { upload, files } = useFiles();
  const [value, setValue] = useState("");
  const [dragging, setDragging] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const prefillRef = useRef<{ text: string; fileId?: string } | null>(null);
  useEffect(() => {
    if (prefill) {
      prefillRef.current = { text: prefill.text, fileId: prefill.fileId };
      setValue(prefill.text);
      textareaRef.current?.focus();
    }
  }, [prefill]);

  // Si el texto de la caja vino de una sugerencia de un archivo que ya no existe (y el usuario no lo editó), se borra
  const liveIds = useMemo(() => new Set(files.map((f) => f.id)), [files]);
  useEffect(() => {
    const p = prefillRef.current;
    if (p?.fileId && !liveIds.has(p.fileId)) {
      setValue((v) => (v === p.text ? "" : v));
      prefillRef.current = null;
    }
  }, [liveIds]);

  // Autoajusta la altura al contenido (máx. ~8 líneas)
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [value]);

  const canSend = value.trim().length >= 3 && !busy;

  function submit() {
    if (!canSend) return;
    onSend(value.trim());
    prefillRef.current = null;
    setValue("");
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  }

  function uploadMany(list: FileList | File[] | null) {
    if (!list) return;
    for (const f of Array.from(list)) void upload(f);
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    uploadMany(e.dataTransfer.files);
  }

  function onPaste(e: ClipboardEvent) {
    if (e.clipboardData.files.length) uploadMany(e.clipboardData.files);
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={cn(
        "rounded-2xl border bg-neutral-50/80 p-3 shadow-xs transition-colors focus-within:border-indigo-300 focus-within:bg-white",
        dragging && "border-indigo-400 bg-indigo-50/60 ring-4 ring-indigo-100",
      )}
    >
      <textarea
        ref={textareaRef}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        rows={2}
        maxLength={1000}
        placeholder={dragging ? "Suelta el archivo para subirlo…" : (placeholder ?? "Pregunta algo sobre tus archivos…")}
        aria-label="Escribe tu pregunta"
        className="block max-h-[200px] w-full resize-none bg-transparent px-1 text-[15px] outline-none placeholder:text-muted-foreground"
      />
      <div className="mt-2 flex items-center gap-2">
        <input
          ref={inputRef}
          type="file"
          multiple
          hidden
          accept={ACCEPTED_FILES}
          onChange={(e) => {
            uploadMany(e.target.files);
            e.target.value = "";
          }}
        />
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label="Subir archivo"
              onClick={() => inputRef.current?.click()}
              className="bg-white"
            >
              <Paperclip />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Subir PDF, DOCX, TXT o MD (se eliminan en 1 hora)</TooltipContent>
        </Tooltip>

        <FilesChip onClick={onOpenFiles} />
        {files.some((f) => f.status === "processing") && (
          <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <Loader2 className="size-3 shrink-0 animate-spin" /> <span className="hidden sm:inline">Procesando archivo…</span>
          </span>
        )}

        <div className="ml-auto flex items-center gap-2">
          {value.length > 800 && <span className="text-xs tabular-nums text-muted-foreground">{value.length}/1000</span>}
          {busy ? (
            <Button type="button" size="icon-sm" onClick={onStop} aria-label="Detener respuesta" className="rounded-lg">
              <Square className="fill-current" />
            </Button>
          ) : (
            <Button type="button" size="icon-sm" disabled={!canSend} onClick={submit} aria-label="Enviar pregunta" className="rounded-lg">
              <ArrowUp />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
