# Decisiones técnicas

## 1. OpenRouter con modelos `:free` (en lugar de APIs de pago)
- **Decisión:** el LLM se consume vía OpenRouter, que expone una API compatible con OpenAI, con modelos gratuitos (el principal y los alternativos se configuran por variable de entorno).
- **Por qué:** el proyecto no debe depender de servicios de pago. Al ser compatible con OpenAI, cambiar de proveedor es cambiar la URL y el nombre del modelo.
- **Costo:** límites bajos, modelos que cambian o desaparecen y posible registro de los prompts por parte del proveedor. Mitigaciones: modelo y *fallbacks* configurables, límites por usuario y aviso de privacidad.
- **Medición:** se compararon modelos por latencia al primer token (algunos modelos grandes tardaban ~11 s; uno más pequeño, ~2,6 s) y se eligió el más rápido como principal. Se probó también la API de Gemini en un script aparte; queda como posible proveedor opcional.
- **En producción:** un modelo de pago con SLA, *rate limiting* compartido (Redis) y caché de respuestas.

## 2. Embeddings locales con Ollama + `bge-m3`
- **Por qué:** `bge-m3` es multilingüe (funciona bien con español) y corre local sin costo ni envío de datos a terceros para la búsqueda.
- **Costo:** descarga de ~1,2 GB y consumo de CPU/RAM; procesar un archivo es más lento que con una API. La dimensión (1024) está fijada en `db/init.sql`; cambiar de modelo implica recrear la columna y reindexar.

## 3. PostgreSQL + pgvector (en lugar de una base vectorial dedicada)
- **Por qué:** una sola base para usuarios, archivos, vectores y texto completo; SQL conocido y una imagen oficial. El volumen (miles de fragmentos) no justifica otro servicio.
- **Índice:** HNSW con distancia coseno. Como cada consulta filtra por usuario, se usa `hnsw.iterative_scan` para que el filtro no deje menos de *k* resultados.
- **Cuándo cambiar:** decenas de millones de vectores o filtrado muy avanzado.

## 4. Chunking
- Si el texto tiene «Artículo N», se corta por artículo (citas precisas); si no, por párrafos. Un fragmento largo se parte con solapamiento.
- **Riesgos:** PDF con columnas o numeración irregular pueden fallar al detectar artículos (se cae al corte por tamaño).

## 5. Archivos temporales y sin copia del original
- **Por qué:** menor riesgo de privacidad y de almacenamiento. Solo se guardan fragmentos y vectores, con borrado en cascada al vencer (1 h) o al eliminar el archivo.
- **Consecuencia:** el historial de chat se guarda solo en el navegador y se poda cuando desaparece el archivo en que se apoyó, porque ya no habría dónde volver a consultar.

## 6. Defensa contra prompt injection en capas
- Las reglas importantes viven en **código** (patrones, compuerta de relevancia, monitor de salida, render seguro, CSP), no solo en el prompt. Detalle y limitaciones en [`SEGURIDAD.md`](SEGURIDAD.md).
- **Alcance estricto:** solo contenido del documento. Un archivo de programación habilita preguntas técnicas sobre su contenido (heurística `looksTechnical`).

## 7. Streaming con SSE (`fetch` + `ReadableStream`)
- **Por qué:** una respuesta de LLM tarda segundos; mostrar los tokens según llegan mejora mucho la experiencia. SSE es más simple que WebSockets para un flujo en un solo sentido.
- **Detalles:** `EventSource` no admite POST, por eso el front lee el stream con `fetch`; hay que desactivar el *buffering* en nginx (y en cualquier proxy delante).

## 8. Sesión con cookie `HttpOnly` y ID token de Google
- **Por qué:** sin contraseñas que guardar, y el JWT en una cookie `HttpOnly` no es accesible desde JavaScript (XSS).
- **Pendiente para producción:** límites compartidos entre réplicas y lista de correos permitidos (`ALLOWED_EMAILS`).

## 9. Qué se quitó
La primera versión incluía un corpus compartido con normativa del consumidor, ingesta en Python y una evaluación de recall@k. Se eliminó para centrar el producto en los archivos del usuario: menos superficie, una sola vía de entrada de datos y respuestas siempre ligadas a un documento que el usuario controla.
