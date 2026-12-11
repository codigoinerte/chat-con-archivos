import { cn } from "@/lib/utils";

/** Esfera degradada del asistente. `loading` la anima mientras se espera la respuesta. */
export function Orb({ className, loading = false, float = false }: { className?: string; loading?: boolean; float?: boolean }) {
  return (
    <div
      aria-hidden
      className={cn("orb size-10", loading && "orb-loader animate-orb-breathe", float && "animate-orb-float", className)}
    />
  );
}
