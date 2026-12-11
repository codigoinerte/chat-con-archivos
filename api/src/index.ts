import express, { type NextFunction, type Request, type Response } from "express";
import { authRouter, requireAuth, sameOriginOnly } from "./auth";
import { config } from "./config";
import { pool } from "./db";
import { streamChat } from "./llm";
import { OutputMonitor, REFUSAL, cleanQuestion, isDocQuestion, looksLikeCodeRequest, looksLikeInjection, type RefusalKind, type Violation } from "./guard";
import { tryAttempt, tryConsume } from "./limits";
import { buildMessages, CANARY } from "./prompt";
import { retrieve, type Source } from "./retrieval";
import { ensureSchema } from "./schema";
import { startSweeper, uploadsRouter } from "./uploads";

const app = express();
app.set("trust proxy", true); // detrás de nginx
app.use(express.json({ limit: "16kb" }));
app.use("/api", sameOriginOnly);

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readQuestion(body: unknown): string {
  const q = (body as { question?: unknown })?.question;
  if (typeof q !== "string" || q.trim().length < 3 || q.length > 1000) {
    throw new HttpError(400, "Envía { question } con 3 a 1000 caracteres");
  }
  const clean = cleanQuestion(q); // sin texto invisible ni saltos de línea
  if (clean.length < 3) throw new HttpError(400, "Envía { question } con 3 a 1000 caracteres");
  return clean;
}

/** Lista opcional de archivos a consultar (si no se envía, se consultan todos los listos del usuario). */
function readFileIds(body: unknown): string[] | undefined {
  const { fileIds } = (body ?? {}) as { fileIds?: unknown };
  if (fileIds === undefined) return undefined;
  if (!Array.isArray(fileIds) || fileIds.length > 50 || !fileIds.every((f) => typeof f === "string" && UUID.test(f))) {
    throw new HttpError(400, "fileIds debe ser una lista de identificadores válidos");
  }
  return fileIds;
}

// --- Rutas públicas ---
app.get("/api/health", async (_req, res) => {
  await pool.query("SELECT 1");
  res.json({ ok: true, models: config.llmModels });
});
app.use("/api", authRouter);

// --- Todo lo siguiente exige sesión de Google ---
app.use("/api", requireAuth);
app.use("/api", uploadsRouter);

/** Solo recuperación (sin LLM): útil para depurar y no gasta cuota del modelo. */
app.post("/api/search", async (req, res) => {
  const question = readQuestion(req.body);
  if (!tryAttempt(req.user!.id)) throw new HttpError(429, "Demasiadas consultas. Intenta más tarde.");
  const results = await retrieve(question, { userId: req.user!.id, fileIds: readFileIds(req.body) });
  res.json({ results });
});

const MAX_SOURCES = 5;

/** Fragmentos que superan el umbral de relevancia (más bajo para «resume el documento» y similares). */
function relevantSources(sources: Source[], question: string): Source[] {
  const floor = isDocQuestion(question) ? 0.2 : config.minRelevance;
  return sources.filter((s) => s.score >= floor).slice(0, MAX_SOURCES);
}

/**
 * RAG completo con Server-Sent Events:
 *   event: sources -> fragmentos usados   event: token   -> texto parcial
 *   event: replace -> reemplaza todo el texto (respuesta bloqueada por el monitor)
 *   event: done    -> modelo que respondió event: error  -> mensaje
 *
 * Capas, de la más barata a la más cara (las primeras no gastan cuota del modelo ni pueden ser «convencidas»):
 *   límite de consultas → patrones de inyección → recuperación → petición de código → relevancia
 *   → cuota del modelo → prompt con delimitadores → monitor de la respuesta.
 */
app.post("/api/ask", async (req, res) => {
  const question = readQuestion(req.body);
  const fileIds = readFileIds(req.body);
  const userId = req.user!.id;
  if (!tryAttempt(userId)) throw new HttpError(429, "Demasiadas consultas en la última hora. Intenta más tarde.");

  res.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache",
    connection: "keep-alive",
    "x-accel-buffering": "no", // que nginx no acumule el stream
  });
  const send = (event: string, data: unknown) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  const abort = new AbortController();
  res.on("close", () => abort.abort());

  /** Respuesta fija (sin llamar al modelo): rechazo o aviso. */
  const finish = (text: string, kind?: RefusalKind) => {
    if (kind) console.warn(`[guard] user=${userId} rechazo=${kind}`);
    send("sources", []);
    send("token", { text });
    send("done", { model: null });
    res.end();
  };

  try {
    // 1. ¿Intenta cambiar las instrucciones? (no hace falta ni buscar en la base)
    if (looksLikeInjection(question)) return finish(REFUSAL.injection, "injection");

    // 2. Recuperación restringida a lo que ve este usuario
    const found = await retrieve(question, { userId, fileIds });
    if (found.length === 0) {
      return finish("No hay documentos disponibles para esta búsqueda. Sube un archivo (puede tardar unos segundos en procesarse) o activa alguno en «Mis archivos».");
    }

    // 3. ¿El archivo trata de programación? Solo entonces se admiten preguntas técnicas
    const technical = found.some((s) => s.technical);
    if (!technical && looksLikeCodeRequest(question)) return finish(REFUSAL.code, "code");

    // 4. Compuerta de relevancia: si nada del documento se parece a la pregunta, ni se consulta al modelo
    const sources = relevantSources(found, question);
    if (sources.length === 0) return finish(REFUSAL.offTopic, "offTopic");

    // 5. Cuota del modelo
    if (!tryConsume(userId)) {
      return finish(`Llegaste al límite de ${config.askLimitPerHour} preguntas por hora. Intenta más tarde.`);
    }

    send("sources", sources.map(({ content, technical: _t, ...meta }) => ({ ...meta, preview: content.slice(0, 300) })));

    // 6. Modelo, con el monitor revisando la respuesta a medida que llega
    const monitor = new OutputMonitor({ allowCode: technical, canary: CANARY });
    let model: string | null = null;
    let violation: Violation | null = null;
    for await (const chunk of streamChat(buildMessages(question, sources, { technical }), abort.signal)) {
      model = chunk.model;
      violation = monitor.push(chunk.text);
      if (violation) break; // al salir del bucle se cancela la solicitud al modelo
      send("token", { text: chunk.text });
    }
    if (violation) {
      abort.abort(); // corta la solicitud al modelo en curso
      console.warn(`[guard] user=${userId} respuesta bloqueada=${violation}`);
      send("replace", { text: violation === "code" ? REFUSAL.code : violation === "leak" ? REFUSAL.leak : REFUSAL.blocked });
    }
    send("done", { model: violation ? null : model });
  } catch (err) {
    if (!abort.signal.aborted) send("error", { message: (err as Error).message });
  }
  res.end();
});

// Express 5 envía aquí los errores de los handlers async
app.use((err: Error & { status?: number; code?: string }, _req: Request, res: Response, _next: NextFunction) => {
  if (res.headersSent) return res.end();
  if (err.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({ error: `El archivo supera el máximo de ${config.maxFileMb} MB` });
  }
  const status = err instanceof HttpError ? err.status : (err.status ?? 500);
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? "Error interno del servidor" : err.message });
});

async function main() {
  await ensureSchema();
  startSweeper();
  app.listen(config.port, () => {
    console.log(`API escuchando en :${config.port} | modelos: ${config.llmModels.join(", ")}`);
  });
}

main().catch((err) => {
  console.error("No se pudo iniciar la API:", err);
  process.exit(1);
});
