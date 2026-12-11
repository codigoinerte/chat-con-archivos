import { pool } from "./db";

/**
 * Migraciones idempotentes que se ejecutan al arrancar la API.
 * La tabla base `chunks` la crea db/init.sql; aquí se agregan usuarios y archivos subidos
 * y se adaptan bases creadas con versiones anteriores del proyecto.
 */
export async function ensureSchema(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id            BIGSERIAL PRIMARY KEY,
      google_sub    TEXT NOT NULL UNIQUE,
      email         TEXT NOT NULL,
      name          TEXT,
      picture       TEXT,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      last_login_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS uploads (
      id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      filename    TEXT NOT NULL,
      mime        TEXT,
      size_bytes  INT NOT NULL,
      status      TEXT NOT NULL DEFAULT 'processing' CHECK (status IN ('processing', 'ready', 'failed')),
      error       TEXT,
      chunk_count INT NOT NULL DEFAULT 0,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      expires_at  TIMESTAMPTZ NOT NULL
    );
    ALTER TABLE uploads ADD COLUMN IF NOT EXISTS suggestions JSONB; -- NULL = aún generándose
    ALTER TABLE uploads ADD COLUMN IF NOT EXISTS is_technical BOOLEAN NOT NULL DEFAULT false; -- el archivo trata de programación

    CREATE INDEX IF NOT EXISTS uploads_user_idx ON uploads (user_id, expires_at);
    CREATE INDEX IF NOT EXISTS uploads_expires_idx ON uploads (expires_at);

    -- Fragmentos de archivos de usuario: se borran en cascada al vencer o eliminar el archivo
    ALTER TABLE chunks ADD COLUMN IF NOT EXISTS upload_id UUID;
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chunks_upload_fk') THEN
        ALTER TABLE chunks ADD CONSTRAINT chunks_upload_fk
          FOREIGN KEY (upload_id) REFERENCES uploads(id) ON DELETE CASCADE;
      END IF;
    END $$;
    CREATE INDEX IF NOT EXISTS chunks_upload_idx ON chunks (upload_id);

    -- Bases creadas cuando existía un corpus compartido (upload_id nulo): ese corpus ya no existe
    DELETE FROM chunks WHERE upload_id IS NULL;
    ALTER TABLE chunks ALTER COLUMN upload_id SET NOT NULL;
    DROP INDEX IF EXISTS chunks_corpus_uq;
    ALTER TABLE chunks DROP CONSTRAINT IF EXISTS chunks_document_chunk_index_key;
    CREATE UNIQUE INDEX IF NOT EXISTS chunks_upload_uq ON chunks (upload_id, chunk_index);
  `);
}
