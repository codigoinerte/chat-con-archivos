-- Se ejecuta solo la primera vez que se crea el volumen pgdata.
-- Las tablas de usuarios y archivos subidos las crea la API al arrancar (api/src/schema.ts).
-- Para recrear: docker compose down -v (borra los datos).

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS chunks (
    id          BIGSERIAL PRIMARY KEY,
    document    TEXT        NOT NULL,          -- nombre del archivo de origen
    article     TEXT,                          -- p. ej. "Artículo 18" (si se detectó)
    page        INT,                           -- página donde empieza el fragmento
    chunk_index INT         NOT NULL,          -- orden dentro del archivo
    content     TEXT        NOT NULL,
    upload_id   UUID        NOT NULL,          -- archivo del usuario (la FK con ON DELETE CASCADE la agrega la API)
    embedding   vector(1024) NOT NULL,         -- bge-m3 = 1024 dimensiones
    tsv         tsvector GENERATED ALWAYS AS (to_tsvector('spanish', content)) STORED,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Búsqueda semántica (distancia coseno)
CREATE INDEX IF NOT EXISTS chunks_embedding_hnsw
    ON chunks USING hnsw (embedding vector_cosine_ops);

-- Búsqueda por texto completo (para una futura búsqueda híbrida)
CREATE INDEX IF NOT EXISTS chunks_tsv_gin
    ON chunks USING gin (tsv);
