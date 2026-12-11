import { Router } from "express";
import multer from "multer";
import { chunkPages } from "./chunker";
import { config } from "./config";
import { pool } from "./db";
import { embedMany, toPgVector } from "./embeddings";
import { extensionOf, extractPages, SUPPORTED_EXTENSIONS } from "./extract";
import { looksTechnical } from "./guard";
import { tryConsume, tryUpload } from "./limits";
import { fallbackSuggestions, generateSuggestions, type Suggestions } from "./suggestions";

export const uploadsRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(), // el archivo original no se guarda: solo su texto procesado
  limits: { fileSize: config.maxFileMb * 1024 * 1024, files: 1 },
});

interface UploadRow {
  id: string;
  filename: string;
  size_bytes: number;
  status: "processing" | "ready" | "failed";
  error: string | null;
  chunk_count: number;
  suggestions: Suggestions | null;
  created_at: Date;
  expires_at: Date;
}

const toDto = (r: UploadRow) => ({
  id: r.id,
  filename: r.filename,
  sizeBytes: r.size_bytes,
  status: r.status,
  error: r.error,
  chunkCount: r.chunk_count,
  suggestions: r.suggestions,
  createdAt: r.created_at.toISOString(),
  expiresAt: r.expires_at.toISOString(),
});

// Multer decodifica los nombres como latin1: se recupera el UTF-8 original (tildes, ñ)
const fixName = (name: string) => Buffer.from(name, "latin1").toString("utf8").replace(/[\\/\u0000-\u001f]/g, "_").slice(0, 200);

/** Lista los archivos vigentes del usuario. `now` permite al navegador corregir su desfase de reloj. */
uploadsRouter.get("/files", async (req, res) => {
  const { rows } = await pool.query<UploadRow>(
    "SELECT * FROM uploads WHERE user_id = $1 AND expires_at > now() ORDER BY created_at DESC",
    [req.user!.id],
  );
  res.json({ now: new Date().toISOString(), ttlMinutes: config.fileTtlMinutes, files: rows.map(toDto) });
});

uploadsRouter.post("/files", upload.single("file"), async (req, res) => {
  const file = req.file;
  if (!file) return res.status(400).json({ error: "Adjunta un archivo en el campo «file»" });

  const filename = fixName(file.originalname);
  const ext = extensionOf(filename);
  if (!(SUPPORTED_EXTENSIONS as readonly string[]).includes(ext)) {
    return res.status(415).json({ error: `Formato no soportado. Usa: ${SUPPORTED_EXTENSIONS.join(", ")}` });
  }

  const userId = req.user!.id;
  if (!tryUpload(userId)) {
    return res.status(429).json({ error: `Subiste demasiados archivos en la última hora (máximo ${config.uploadLimitPerHour}). Intenta más tarde.` });
  }
  const { rows: count } = await pool.query<{ n: string }>(
    "SELECT count(*) AS n FROM uploads WHERE user_id = $1 AND expires_at > now()",
    [userId],
  );
  if (Number(count[0].n) >= config.maxFilesPerUser) {
    return res.status(429).json({ error: `Máximo ${config.maxFilesPerUser} archivos a la vez. Elimina alguno o espera a que venza.` });
  }

  const { rows } = await pool.query<UploadRow>(
    `INSERT INTO uploads (user_id, filename, mime, size_bytes, expires_at)
     VALUES ($1, $2, $3, $4, now() + make_interval(mins => $5))
     RETURNING *`,
    [userId, filename, file.mimetype, file.size, config.fileTtlMinutes],
  );
  const row = rows[0];
  res.status(202).json({ file: toDto(row) }); // se procesa en segundo plano; el front consulta el estado

  enqueue(() => processUpload(row.id, file.buffer, ext));
});

uploadsRouter.delete("/files/:id", async (req, res) => {
  const { rowCount } = await pool.query("DELETE FROM uploads WHERE id::text = $1 AND user_id = $2", [
    req.params.id,
    req.user!.id,
  ]); // los fragmentos se borran en cascada
  if (!rowCount) return res.status(404).json({ error: "Archivo no encontrado" });
  res.json({ ok: true });
});

// --- Procesamiento en segundo plano (uno a la vez: los embeddings usan CPU) ---

let queue: Promise<void> = Promise.resolve();
function enqueue(task: () => Promise<void>) {
  queue = queue.then(task).catch((err) => console.error("[uploads] tarea fallida:", err));
}

const BATCH = 8;

async function processUpload(id: string, buffer: Buffer, ext: string): Promise<void> {
  try {
    const pages = await extractPages(buffer, ext);
    const chunks = chunkPages(pages);
    if (chunks.length === 0) throw new Error("No se pudo extraer texto del archivo (¿es un escaneo?)");
    if (chunks.length > config.maxChunksPerFile) {
      throw new Error(`El archivo es demasiado largo (${chunks.length} fragmentos; el máximo es ${config.maxChunksPerFile})`);
    }

    const technical = looksTechnical(pages.map((p) => p.text).join("\n"));
    const { rows } = await pool.query<{ filename: string; user_id: string }>("SELECT filename, user_id FROM uploads WHERE id = $1", [id]);
    if (rows.length === 0) return; // lo eliminaron mientras esperaba en la cola
    const { filename } = rows[0];
    const userId = Number(rows[0].user_id);

    for (let i = 0; i < chunks.length; i += BATCH) {
      const batch = chunks.slice(i, i + BATCH);
      const vectors = await embedMany(batch.map((c) => c.content));
      const values: unknown[] = [];
      const placeholders = batch.map((c, j) => {
        const o = values.length;
        values.push(id, filename, c.article, c.page, i + j, c.content, toPgVector(vectors[j]));
        return `($${o + 1}, $${o + 2}, $${o + 3}, $${o + 4}, $${o + 5}, $${o + 6}, $${o + 7}::vector)`;
      });
      await pool.query(
        `INSERT INTO chunks (upload_id, document, article, page, chunk_index, content, embedding)
         VALUES ${placeholders.join(", ")}`,
        values,
      );
    }
    await pool.query("UPDATE uploads SET status = 'ready', chunk_count = $2, is_technical = $3 WHERE id = $1", [id, chunks.length, technical]);
    // El archivo ya se puede consultar; las sugerencias personalizadas llegan después
    enqueue(() => buildSuggestions(id, userId, filename, chunks.map((c) => c.content), technical));
  } catch (err) {
    console.error(`[uploads] ${id}:`, (err as Error).message);
    await pool
      .query("UPDATE uploads SET status = 'failed', error = $2 WHERE id = $1", [id, (err as Error).message.slice(0, 300)])
      .catch(() => undefined);
  }
}

/** Genera sugerencias a partir del contenido (1 solicitud al modelo, contada en el límite del usuario). */
async function buildSuggestions(id: string, userId: number, filename: string, texts: string[], technical: boolean): Promise<void> {
  let result: Suggestions;
  try {
    if (!config.openRouterKey || !tryConsume(userId)) throw new Error("sin cuota para generar sugerencias");
    result = await generateSuggestions(filename, texts, technical);
  } catch (err) {
    console.warn(`[uploads] sugerencias de ${id}: ${(err as Error).message}`);
    result = fallbackSuggestions(filename);
  }
  await pool.query("UPDATE uploads SET suggestions = $2 WHERE id = $1", [id, JSON.stringify(result)]).catch(() => undefined);
}

// --- Vencimiento: los archivos viven FILE_TTL_MINUTES y luego se borran con sus fragmentos ---

export async function purgeExpired(): Promise<number> {
  const { rowCount } = await pool.query("DELETE FROM uploads WHERE expires_at <= now()");
  return rowCount ?? 0;
}

export function startSweeper(): void {
  const run = () =>
    purgeExpired()
      .then((n) => n && console.log(`[uploads] ${n} archivo(s) vencido(s) eliminado(s)`))
      .catch((err) => console.error("[uploads] error al limpiar:", err));
  run();
  setInterval(run, 60_000).unref();
}
