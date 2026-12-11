import { useRef, useState, type DragEvent } from "react";
import { FolderOpen, ShieldCheck, Timer, UploadCloud } from "lucide-react";
import { FileCard } from "@/components/files/FileCard";
import { Skeleton } from "@/components/ui/skeleton";
import { useFiles } from "@/hooks/useFiles";
import { ACCEPTED_FILES } from "@/lib/format";
import { cn } from "@/lib/utils";

export function FilesView() {
  const { files, ttlMinutes, upload, loaded } = useFiles();
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  function uploadMany(list: FileList | null) {
    if (list) for (const f of Array.from(list)) void upload(f);
  }
  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    uploadMany(e.dataTransfer.files);
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-5 sm:space-y-6 sm:py-8">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Mis archivos</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Sube documentos y pregúntale al asistente sobre ellos. Son privados: solo tú puedes consultarlos.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex items-start gap-3 rounded-xl border bg-white p-3 text-xs">
          <Timer className="mt-0.5 size-4 shrink-0 text-indigo-500" />
          <span>
            Cada archivo se <strong>elimina solo {ttlMinutes} minutos</strong> después de subirlo, junto con todo su contenido
            procesado.
          </span>
        </div>
        <div className="flex items-start gap-3 rounded-xl border bg-white p-3 text-xs">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-teal-600" />
          <span>No se guarda el archivo original: solo fragmentos de texto para poder buscar en ellos.</span>
        </div>
      </div>

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          "flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed bg-neutral-50/60 px-6 py-6 text-center sm:py-10 transition-colors hover:border-indigo-300 hover:bg-indigo-50/40",
          dragging && "border-indigo-400 bg-indigo-50",
        )}
      >
        <div className="flex size-11 items-center justify-center rounded-xl bg-white shadow-xs ring-1 ring-border">
          <UploadCloud className="size-5 text-indigo-500" />
        </div>
        <span className="text-sm font-medium">Arrastra tus archivos aquí o haz clic para elegirlos</span>
        <span className="text-xs text-muted-foreground">PDF, DOCX, TXT o MD · hasta 10 MB cada uno · máximo 5 a la vez</span>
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
      </button>

      <section aria-label="Archivos subidos" className="space-y-3">
        {!loaded && <Skeleton className="h-28 w-full rounded-2xl" />}
        {loaded && files.length === 0 && (
          <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-muted-foreground">
            <FolderOpen className="size-8 opacity-40" />
            No tienes archivos vigentes.
          </div>
        )}
        {files.map((f) => (
          <FileCard key={f.id} file={f} />
        ))}
      </section>
    </div>
  );
}
