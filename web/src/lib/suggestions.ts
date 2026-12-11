import type { FileItem, QuickAction } from "@/types";

/** Una sugerencia; `fileId` indica el archivo del que se generó. */
export interface Suggested {
  text: string;
  fileId?: string;
}
export type SuggestedAction = QuickAction & { fileId?: string };

export interface SuggestionSet {
  actions: SuggestedAction[];
  prompts: Suggested[];
  /** Texto como «Basadas en «contrato.pdf»» cuando vienen de archivos. */
  label: string | null;
  /** Hay archivos listos cuyas sugerencias todavía se están generando. */
  pending: boolean;
  /** No hay archivos activos: se invita a subir uno en vez de mostrar sugerencias genéricas. */
  needsFiles: boolean;
  /** Nombre del archivo que se está procesando (y aún no hay nada más que sugerir): se muestra un loader. */
  processingName: string | null;
  /** Último archivo que falló al procesarse (se explica el motivo en vez de solo invitar a subir otro). */
  failed: { filename: string; error: string } | null;
}

/** Toma elementos de varias listas por turnos (1.º de cada archivo, luego 2.º...) hasta `max`. */
function roundRobin<T>(lists: T[][], max: number): T[] {
  const out: T[] = [];
  for (let i = 0; out.length < max && lists.some((l) => i < l.length); i++) {
    for (const l of lists) if (i < l.length && out.length < max) out.push(l[i]);
  }
  return out;
}

/**
 * Qué mostrar en la pantalla de inicio:
 *  - con archivos activos → sugerencias generadas desde su contenido;
 *  - sin archivos activos → invitación a subir uno (sin sugerencias genéricas).
 */
export function buildSuggestions(allFiles: FileItem[], activeIds: string[]): SuggestionSet {
  const activeFiles = allFiles.filter((f) => f.status === "ready" && activeIds.includes(f.id));
  const processing = allFiles.filter((f) => f.status === "processing");
  const base: SuggestionSet = {
    actions: [],
    prompts: [],
    label: null,
    pending: false,
    needsFiles: false,
    processingName: null,
    failed: null,
  };

  if (activeFiles.length === 0) {
    // Hay un archivo en proceso: se muestra un loader en lugar de invitar a subir otro
    if (processing.length > 0) return { ...base, processingName: processing[0].filename };
    // Sin archivos no hay nada «a medida» que sugerir: se invita a subir uno
    const bad = allFiles.find((f) => f.status === "failed");
    return {
      ...base,
      needsFiles: true,
      failed: bad ? { filename: bad.filename, error: bad.error ?? "No se pudo procesar el archivo" } : null,
    };
  }

  const withSugg = activeFiles.filter((f) => f.suggestions);
  const pending = activeFiles.length > withSugg.length;
  const label = activeFiles.length === 1 ? `«${activeFiles[0].filename}»` : "tus archivos";

  // Todavía se están generando: tarjetas de carga
  if (withSugg.length === 0) return { ...base, label, pending: true };

  const actions = roundRobin(
    withSugg.map((f) => f.suggestions!.actions.map((a) => ({ ...a, fileId: f.id }))),
    3,
  );
  const prompts = roundRobin(
    withSugg.map((f) => f.suggestions!.prompts.map((text) => ({ text, fileId: f.id }))),
    6,
  );
  return { ...base, actions, prompts, label, pending };
}
