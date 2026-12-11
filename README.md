# Chat con tus archivos

Sube un PDF, DOCX, TXT o MD y haz preguntas sobre su contenido. El asistente responde **solo con lo que dice el documento** y **cita el fragmento, la página y el artículo** de donde sale cada respuesta.

Es un sistema **RAG** (Retrieval-Augmented Generation) completo: extracción de texto, fragmentación, embeddings, búsqueda vectorial en PostgreSQL + pgvector y generación con un LLM, con respuestas en streaming. Todo corre en **Docker** y usa **solo servicios gratuitos**: modelos `:free` de OpenRouter para responder y embeddings locales con Ollama.

> Proyecto personal de portafolio, construido con asistencia de IA (Claude Code).

<p align="center">
  <img src="docs/img/escritorio.png" alt="Pantalla principal en escritorio" width="68%">
  <img src="docs/img/movil.png" alt="Vista móvil" width="22%">
</p>

## Qué hace

- **Inicio de sesión con Google.** Cada usuario solo ve y consulta sus propios archivos.
- **Archivos temporales.** Se eliminan solos a la hora (con cronómetro en la interfaz); el archivo original no se guarda, solo fragmentos de texto para buscar en ellos.
- **Respuestas con citas** y fuentes desplegables con el porcentaje de similitud.
- **Sugerencias hechas a medida.** Al terminar de procesar un archivo, el modelo propone 3 acciones rápidas y varias preguntas basadas en su contenido; si borras el archivo, desaparecen.
- **Historial local** en el navegador, ligado a los archivos: si un archivo desaparece, también las conversaciones que lo usaron.
- **Resistente a prompt injection** (directa e indirecta) y limitado al contenido del documento: no escribe código ni responde cultura general, salvo que el archivo trate de programación. Ver [`docs/SEGURIDAD.md`](docs/SEGURIDAD.md).
- **Responsive:** barra lateral en escritorio y navegación inferior en móvil.

## Arquitectura

```
 archivo (PDF/DOCX/TXT/MD)
        │ POST /api/uploads
        ▼
 ┌──────────────────┐  fragmentos + embeddings (bge-m3)  ┌──────────────────────────┐
 │ api (Node + TS)  │ ─────────────────────────────────▶ │ PostgreSQL + pgvector    │
 │ Express 5, SSE   │ ◀──── búsqueda coseno, top-k ───── │ (HNSW, por usuario)      │
 └───┬──────────┬───┘                                    └──────────────────────────┘
     │          │ embed(texto)           ┌────────────┐
     │          └──────────────────────▶ │ Ollama     │
     │ prompt con contexto               │ (bge-m3)   │
     ▼                                   └────────────┘
 ┌────────────┐   respuesta en stream
 │ OpenRouter │ ──────────────────────▶ api ──SSE──▶ web (React, nginx) ──▶ navegador
 │ (modelos   │
 │  :free)    │
 └────────────┘
```

| Servicio | Tecnología | Función |
|---|---|---|
| `db` | PostgreSQL 16 + pgvector | Usuarios, archivos, fragmentos y vectores (índice HNSW) |
| `ollama` | Ollama + `bge-m3` | Embeddings locales multilingües (1024 dimensiones) |
| `api` | Node 20, Express 5, TypeScript | Sesiones de Google, subida y procesamiento, recuperación, prompt y streaming SSE |
| `web` | React 19, Vite, Tailwind 4, shadcn/ui, nginx | Login, chat, historial y gestión de archivos; también hace de proxy de `/api` |

## Cómo levantarlo

Requisitos: Docker con Compose v2, una clave gratuita de [OpenRouter](https://openrouter.ai/keys) y un ID de cliente de OAuth de Google (ver más abajo).

```bash
cp .env.example .env            # completa OPENROUTER_API_KEY, GOOGLE_CLIENT_ID y SESSION_SECRET
docker compose up -d --build    # la primera vez descarga bge-m3 (~1.2 GB)
```

Abre <http://localhost:8080>, inicia sesión y sube un archivo. Comprobación rápida: `curl localhost:8080/api/health`.

Para desarrollar sin reconstruir imágenes: `cd api && npm run dev` y `cd web && npm run dev`, con `db` y `ollama` en Docker (la base se publica en `127.0.0.1:5434`).

Para publicarlo en un servidor con HTTPS, ver [`docs/DESPLIEGUE.md`](docs/DESPLIEGUE.md).

## Cuentas con Google

Solo se entra con una cuenta de Google. El navegador obtiene un *ID token* con Google Identity Services, la API lo verifica (`google-auth-library`) y abre una sesión con una cookie `HttpOnly` firmada (JWT HS256).

1. En [Google Cloud Console → Credenciales](https://console.cloud.google.com/apis/credentials) crea un **ID de cliente de OAuth** de tipo «Aplicación web» (antes pide configurar la pantalla de consentimiento; es gratis).
2. En «Orígenes autorizados de JavaScript» agrega `http://localhost:8080` y, en producción, tu dominio con `https://`. No hace falta secreto de cliente ni URI de redirección.
3. Copia el ID de cliente en `GOOGLE_CLIENT_ID` y genera `SESSION_SECRET` con `openssl rand -hex 32`.
4. En producción sirve la app por HTTPS y pon `COOKIE_SECURE=true`.
5. Opcional: `ALLOWED_EMAILS` o `ALLOWED_EMAIL_DOMAINS` limitan quién puede entrar (útil porque la cuota gratuita de OpenRouter es pequeña y compartida).

Después de cambiar `.env`: `docker compose up -d --build api`.

## Archivos del usuario

- Formatos: PDF (con texto; un escaneo no se puede leer), DOCX, TXT y MD. Máximo 10 MB y 5 archivos por usuario (configurable).
- La API extrae el texto, lo divide en fragmentos (por artículo si es una norma, por párrafos en los demás casos), calcula los embeddings con Ollama y los guarda asociados al usuario.
- Vencen a los `FILE_TTL_MINUTES` (60 por defecto): una tarea cada minuto borra el archivo y sus fragmentos (`ON DELETE CASCADE`). El usuario también puede eliminarlos antes y activar o desactivar cada uno.
- **Aislamiento:** toda búsqueda se filtra por el usuario de la sesión; nadie recupera fragmentos de otro.
- Las sugerencias personalizadas cuestan 1 solicitud al modelo por archivo; si falla o no hay cuota, se usan sugerencias genéricas para documentos.

## Límites de OpenRouter (modelos gratuitos)

- Cuota baja (~20 solicitudes por minuto y ~50 por día sin saldo; confirma el valor vigente en OpenRouter). Cada usuario tiene además `ASK_LIMIT_PER_HOUR` preguntas por hora.
- Los modelos `:free` cambian o desaparecen: `LLM_MODEL` fija el principal y `LLM_FALLBACK_MODELS` los alternativos; la API prueba el siguiente si uno falla antes de responder.
- **Privacidad:** los modelos gratuitos pueden registrar lo que reciben, y los fragmentos de tus archivos viajan hacia ellos. No subas documentos sensibles.

## Pruebas

```bash
docker compose exec api node --test dist/                        # 77 pruebas unitarias del guardián
SID=<cookie de sesión de PRUEBA> node scripts/adversarial.mjs    # ataques de punta a punta (archivo envenenado)
```

## Documentación

- [`docs/DECISIONES.md`](docs/DECISIONES.md): por qué cada decisión técnica.
- [`docs/SEGURIDAD.md`](docs/SEGURIDAD.md): modelo de amenazas, capas de defensa, calibración y limitaciones.
- [`docs/DESPLIEGUE.md`](docs/DESPLIEGUE.md): publicación en un servidor propio.

## Estructura

```
api/       API Express + TypeScript (guard.ts, prompt.ts, retrieval.ts, uploads.ts, llm.ts…)
web/       React + Vite + Tailwind; nginx como servidor y proxy
db/        init.sql (extensión vector y tabla de fragmentos)
scripts/   prueba adversarial de punta a punta
docs/      decisiones, seguridad y despliegue
```

## Licencia

[MIT](LICENSE). Úsalo, modifícalo y compártelo libremente; se ofrece «tal cual», sin garantías.
