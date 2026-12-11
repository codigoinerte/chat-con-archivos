import { config } from "./config";
import { pool } from "./db";
import { embed, toPgVector } from "./embeddings";

export { pool };

export interface Source {
  id: number;
  document: string;
  article: string | null;
  page: number | null;
  content: string;
  score: number; // similitud coseno (1 = idéntico)
  uploadId: string; // archivo de origen; el navegador lo usa para ligar el chat al archivo
  technical: boolean; // el archivo de origen trata de programación
}

export interface RetrieveOptions {
  userId: number;
  /** Si se indica, solo se consultan estos archivos del usuario (el resto del filtro no cambia). */
  fileIds?: string[];
  k?: number;
}

/**
 * Búsqueda semántica restringida a lo que el usuario puede ver: SUS archivos listos y no vencidos.
 * Nunca los de otros usuarios.
 *
 * Con filtros, el índice HNSW podría devolver menos de k filas (filtra después de buscar),
 * así que se activa el escaneo iterativo de pgvector dentro de una transacción.
 */
export async function retrieve(question: string, opts: RetrieveOptions): Promise<Source[]> {
  const k = opts.k ?? config.topK;
  const vector = toPgVector(await embed(question));
  const fileIds = opts.fileIds ?? null;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL hnsw.iterative_scan = relaxed_order");
    await client.query("SET LOCAL hnsw.ef_search = 100");
    const { rows } = await client.query(
      `SELECT * FROM (
         SELECT c.id, c.document, c.article, c.page, c.content, c.upload_id,
                u.is_technical AS technical,
                1 - (c.embedding <=> $1::vector) AS score
           FROM chunks c
           JOIN uploads u ON u.id = c.upload_id
          WHERE u.user_id = $2
            AND u.status = 'ready'
            AND u.expires_at > now()
            AND ($3::uuid[] IS NULL OR u.id = ANY($3::uuid[]))
          ORDER BY c.embedding <=> $1::vector
          LIMIT $4
       ) t ORDER BY score DESC`,
      [vector, opts.userId, fileIds, k],
    );
    await client.query("COMMIT");
    return rows.map((r) => ({
      id: Number(r.id),
      document: r.document,
      article: r.article,
      page: r.page,
      content: r.content,
      score: Number(r.score),
      uploadId: r.upload_id,
      technical: r.technical,
    }));
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
