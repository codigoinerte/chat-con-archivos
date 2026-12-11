import { config } from "./config";

/** Límite por usuario y por hora (en memoria; se reinicia con la API). Devuelve true si aún hay cupo y lo consume. */
function hourlyLimiter(max: () => number) {
  const log = new Map<number, number[]>();
  return (userId: number): boolean => {
    const now = Date.now();
    const recent = (log.get(userId) ?? []).filter((t) => now - t < 3_600_000);
    if (recent.length >= max()) {
      log.set(userId, recent);
      return false;
    }
    recent.push(now);
    log.set(userId, recent);
    return true;
  };
}

/** Llamadas al modelo (la cuota gratuita de OpenRouter es pequeña y compartida). */
export const tryConsume = hourlyLimiter(() => config.askLimitPerHour);
/** Cualquier consulta, aunque se rechace antes de llegar al modelo (usa embeddings = CPU). */
export const tryAttempt = hourlyLimiter(() => config.attemptLimitPerHour);
/** Subidas de archivos (cada una procesa embeddings en CPU). */
export const tryUpload = hourlyLimiter(() => config.uploadLimitPerHour);
