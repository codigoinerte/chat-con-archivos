import { useState } from "react";
import { AlertTriangle, Clock, FileText, Loader2, Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { useFiles, useTick } from "@/hooks/useFiles";
import { formatBytes, formatCountdown } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { FileItem } from "@/types";

export function FileCard({ file }: { file: FileItem }) {
  const { activeIds, toggleActive, remove, serverNow, ttlMinutes } = useFiles();
  const [confirming, setConfirming] = useState(false);
  useTick();

  const total = ttlMinutes * 60_000;
  const remaining = Math.max(0, new Date(file.expiresAt).getTime() - serverNow());
  const pct = Math.min(100, (remaining / total) * 100);
  const urgent = remaining < 5 * 60_000;
  const active = activeIds.includes(file.id);

  return (
    <div className="animate-rise rounded-2xl border bg-white p-4 shadow-xs">
      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
          <FileText className="size-5" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-medium" title={file.filename}>
              {file.filename}
            </span>
            {file.status === "processing" && (
              <Badge variant="secondary" className="gap-1">
                <Loader2 className="size-3 animate-spin" /> Procesando
              </Badge>
            )}
            {file.status === "ready" && <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">Listo</Badge>}
            {file.status === "failed" && (
              <Badge variant="destructive" className="gap-1">
                <AlertTriangle className="size-3" /> Error
              </Badge>
            )}
          </div>
          <div className="mt-0.5 text-xs text-muted-foreground">
            {formatBytes(file.sizeBytes)}
            {file.status === "ready" && ` · ${file.chunkCount} fragmentos`}
          </div>
          {file.error && <p className="mt-1 text-xs text-destructive">{file.error}</p>}
        </div>

        <div className="flex shrink-0 items-center gap-3">
          {file.status === "ready" && (
            <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
              <span className="hidden sm:inline">Usar en el chat</span>
              <Switch checked={active} onCheckedChange={() => toggleActive(file.id)} aria-label={`Usar «${file.filename}» en el chat`} />
            </label>
          )}
          <Button variant="ghost" size="icon-sm" aria-label={`Eliminar «${file.filename}»`} onClick={() => setConfirming(true)}>
            <Trash2 />
          </Button>
        </div>
      </div>

      <div className="mt-4">
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <span className="flex items-center gap-1 text-muted-foreground">
            <Clock className="size-3" /> Se eliminará automáticamente en
          </span>
          <span className={cn("font-semibold tabular-nums", urgent ? "text-amber-700" : "text-foreground")}>
            {formatCountdown(remaining)}
          </span>
        </div>
        <Progress
          value={pct}
          aria-label="Tiempo restante"
          className={cn("h-1.5", urgent ? "bg-amber-100 [&>div]:bg-amber-500" : "bg-indigo-100 [&>div]:bg-indigo-500")}
        />
      </div>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar este archivo?</AlertDialogTitle>
            <AlertDialogDescription>
              «{file.filename}» y su contenido procesado se borrarán de inmediato y ya no podrás hacer preguntas sobre él.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => void remove(file.id)}>Eliminar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
