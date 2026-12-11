import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { api, ApiError } from "@/lib/api";
import type { FileItem } from "@/types";

interface FilesState {
  files: FileItem[];
  ttlMinutes: number;
  /** Ids de archivos listos y marcados para usarse en el chat. */
  activeIds: string[];
  toggleActive: (id: string) => void;
  upload: (file: File) => Promise<void>;
  remove: (id: string) => Promise<void>;
  /** Hora actual según el servidor (corrige relojes desfasados al contar el tiempo restante). */
  serverNow: () => number;
  loaded: boolean;
}

const FilesContext = createContext<FilesState | null>(null);

export function FilesProvider({ children }: { children: ReactNode }) {
  const { expire } = useAuth();
  const [files, setFiles] = useState<FileItem[]>([]);
  const [ttlMinutes, setTtlMinutes] = useState(60);
  const [disabledIds, setDisabledIds] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const offset = useRef(0); // serverNow - Date.now()
  const knownNames = useRef(new Map<string, string>());

  const serverNow = useCallback(() => Date.now() + offset.current, []);

  const handleError = useCallback(
    (e: unknown) => {
      if (e instanceof ApiError && e.status === 401) return expire();
      toast.error(e instanceof Error ? e.message : "Ocurrió un error");
    },
    [expire],
  );

  const refresh = useCallback(async () => {
    try {
      const data = await api.listFiles();
      offset.current = new Date(data.now).getTime() - Date.now();
      setTtlMinutes(data.ttlMinutes);
      setFiles((prev) => {
        // Aviso cuando un archivo desaparece porque venció en el servidor
        const ids = new Set(data.files.map((f) => f.id));
        for (const old of prev) {
          if (!ids.has(old.id) && new Date(old.expiresAt).getTime() <= Date.now() + offset.current + 5000) {
            toast.info(`«${old.filename}» venció y fue eliminado`);
          }
        }
        return data.files;
      });
      data.files.forEach((f) => knownNames.current.set(f.id, f.filename));
      setLoaded(true);
    } catch (e) {
      handleError(e);
    }
  }, [handleError]);

  // Carga inicial + sondeo: rápido mientras algo se procesa, lento si no
  // (también mientras un archivo listo espera sus sugerencias personalizadas)
  const processing = files.some((f) => f.status === "processing" || (f.status === "ready" && f.suggestions === null));
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    const id = setInterval(() => void refresh(), processing ? 1500 : 20_000);
    return () => clearInterval(id);
  }, [processing, refresh]);

  // Cuando se cumple el vencimiento de alguno, se vuelve a consultar al servidor
  useEffect(() => {
    const next = files.map((f) => new Date(f.expiresAt).getTime()).sort((a, b) => a - b)[0];
    if (!next) return;
    const wait = Math.max(500, next - serverNow() + 1500);
    const id = setTimeout(() => void refresh(), Math.min(wait, 2_147_000_000));
    return () => clearTimeout(id);
  }, [files, refresh, serverNow]);

  const upload = useCallback(
    async (file: File) => {
      try {
        const { file: created } = await api.uploadFile(file);
        setFiles((prev) => [created, ...prev.filter((f) => f.id !== created.id)]);
        toast.success(`«${created.filename}» subido. Procesando…`);
      } catch (e) {
        handleError(e);
      }
    },
    [handleError],
  );

  const remove = useCallback(
    async (id: string) => {
      try {
        await api.deleteFile(id);
        setFiles((prev) => prev.filter((f) => f.id !== id));
      } catch (e) {
        handleError(e);
      }
    },
    [handleError],
  );

  const toggleActive = useCallback(
    (id: string) => setDisabledIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id])),
    [],
  );

  const activeIds = useMemo(
    () => files.filter((f) => f.status === "ready" && !disabledIds.includes(f.id)).map((f) => f.id),
    [files, disabledIds],
  );

  const value = useMemo(
    () => ({ files, ttlMinutes, activeIds, toggleActive, upload, remove, serverNow, loaded }),
    [files, ttlMinutes, activeIds, toggleActive, upload, remove, serverNow, loaded],
  );
  return <FilesContext.Provider value={value}>{children}</FilesContext.Provider>;
}

export function useFiles(): FilesState {
  const ctx = useContext(FilesContext);
  if (!ctx) throw new Error("useFiles debe usarse dentro de <FilesProvider>");
  return ctx;
}

/** Re-renderiza cada segundo: para los cronómetros de vencimiento. */
export function useTick(intervalMs = 1000): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return tick;
}
