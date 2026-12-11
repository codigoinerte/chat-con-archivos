import { randomBytes } from "node:crypto";

function int(name: string, fallback: number): number {
  const raw = process.env[name];
  const value = raw ? Number.parseInt(raw, 10) : fallback;
  if (Number.isNaN(value)) throw new Error(`${name} debe ser un número`);
  return value;
}

function list(name: string): string[] {
  return (process.env[name] ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export const config = {
  port: int("PORT", 3000),
  databaseUrl: process.env.DATABASE_URL ?? "postgres://rag:rag@localhost:5434/rag",
  ollamaUrl: (process.env.OLLAMA_URL ?? "http://localhost:11434").replace(/\/$/, ""),
  embedModel: process.env.EMBED_MODEL ?? "bge-m3",
  topK: int("TOP_K", 5),
  openRouterKey: process.env.OPENROUTER_API_KEY ?? "",
  llmModels: [
    process.env.LLM_MODEL ?? "nvidia/nemotron-3.5-super-vl:free",
    ...(process.env.LLM_FALLBACK_MODELS ?? "")
      .split(",")
      .map((m) => m.trim())
      .filter(Boolean),
  ],
  llmTemperature: Number(process.env.LLM_TEMPERATURE ?? "0.2"),

  // --- Cuentas (Google) ---
  googleClientId: process.env.GOOGLE_CLIENT_ID ?? "",
  sessionSecret: process.env.SESSION_SECRET ?? "",
  sessionDays: int("SESSION_DAYS", 7),
  cookieSecure: process.env.COOKIE_SECURE === "true", // true cuando se sirve por HTTPS
  allowedEmails: list("ALLOWED_EMAILS"), // vacío = cualquier cuenta de Google
  allowedDomains: list("ALLOWED_EMAIL_DOMAINS"), // p. ej. "gmail.com"

  // --- Archivos subidos por el usuario ---
  fileTtlMinutes: int("FILE_TTL_MINUTES", 60),
  maxFileMb: int("MAX_FILE_MB", 10),
  maxFilesPerUser: int("MAX_FILES_PER_USER", 5),
  maxChunksPerFile: int("MAX_CHUNKS_PER_FILE", 300),
  askLimitPerHour: int("ASK_LIMIT_PER_HOUR", 20), // protege la cuota gratuita de OpenRouter
  attemptLimitPerHour: int("ATTEMPT_LIMIT_PER_HOUR", 120), // todas las consultas (también las rechazadas): protege la CPU de embeddings
  uploadLimitPerHour: int("UPLOAD_LIMIT_PER_HOUR", 15), // subir y borrar en bucle también gasta CPU

  // --- Alcance ---
  // Similitud coseno mínima entre la pregunta y el mejor fragmento. Medido con bge-m3 sobre archivos de usuario:
  // en tema 0.35–0.64, fuera de tema 0.21–0.38 (zona gris 0.35–0.40). Preguntas como «¿qué obligaciones se mencionan?»
  // se parecen menos a un fragmento concreto, por eso el umbral no es más alto.
  minRelevance: Number(process.env.MIN_RELEVANCE ?? "0.35"),
};

if (!config.openRouterKey) {
  console.warn("[config] Falta OPENROUTER_API_KEY: /api/ask fallará hasta que la configures en .env");
}
if (!config.googleClientId) {
  console.warn("[config] Falta GOOGLE_CLIENT_ID: nadie podrá iniciar sesión hasta que lo configures en .env");
}
if (!config.sessionSecret) {
  config.sessionSecret = randomBytes(32).toString("hex");
  console.warn("[config] Falta SESSION_SECRET: se generó uno temporal (las sesiones se pierden al reiniciar la API)");
}
