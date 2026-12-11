import { useRef } from "react";
import { Orb } from "@/components/layout/Orb";
import { useTick } from "@/hooks/useFiles";
import type { Stage } from "@/types";

const LABELS: Partial<Record<Stage, string>> = {
  searching: "Buscando en los documentos…",
  thinking: "Analizando las fuentes y redactando la respuesta…",
};

/** Indicador de espera animado: esfera que respira con un destello giratorio, texto con brillo y líneas fantasma. */
export function AssistantLoader({ stage }: { stage: Stage }) {
  const startedAt = useRef(Date.now());
  useTick();
  const seconds = Math.floor((Date.now() - startedAt.current) / 1000);

  return (
    <div role="status" aria-live="polite" className="flex items-start gap-3">
      <div className="flex size-8 shrink-0 items-center justify-center">
        <Orb loading className="size-6" />
      </div>
      <div className="min-w-0 flex-1 pt-1">
        <div className="flex items-baseline gap-2">
          <span className="shimmer-text text-sm font-medium">{LABELS[stage] ?? "Pensando…"}</span>
          <span className="text-xs tabular-nums text-muted-foreground">{seconds}s</span>
        </div>
        <div className="mt-3 space-y-2">
          <div className="shimmer-line h-3 w-[85%] rounded-full" />
          <div className="shimmer-line h-3 w-[65%] rounded-full" />
          <div className="shimmer-line h-3 w-[40%] rounded-full" />
        </div>
        {seconds >= 8 && (
          <p className="mt-3 text-xs text-muted-foreground">
            Los modelos gratuitos pueden tardar unos segundos más. Sigue trabajando, la respuesta llegará sola.
          </p>
        )}
      </div>
    </div>
  );
}
