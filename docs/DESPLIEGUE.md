# Despliegue en un servidor propio

Guía para publicar la app en un VPS con Docker, detrás de un proxy inverso con HTTPS. El contenedor `web` (nginx) ya sirve el front y hace de proxy de `/api` hacia la API; el proxy del servidor solo añade HTTPS.

> Esta guía describe el procedimiento previsto. Revísala contra tu servidor antes de seguirla al pie de la letra.

## Requisitos

- Docker con Compose v2 y un dominio (o subdominio) apuntando al servidor.
- Recursos: el modelo de embeddings `bge-m3` ocupa ~1,2 GB en disco y necesita unos 2 GB de RAM mientras procesa; con PostgreSQL, la API y nginx conviene tener **4 GB de RAM** o más y algo de *swap*. Con menos, el procesamiento de archivos puede fallar o ser muy lento.
- Una clave de [OpenRouter](https://openrouter.ai/keys) y un ID de cliente de OAuth de Google.

## 1. Google

En la consola de Google Cloud, al ID de cliente de OAuth agrega `https://tu-dominio` a «Orígenes autorizados de JavaScript». Si la pantalla de consentimiento está en modo «Pruebas», solo podrán entrar los usuarios de prueba que añadas; para abrirla a cualquiera hay que publicarla.

## 2. Configuración

```bash
git clone <url-del-repositorio> chat-con-archivos && cd chat-con-archivos
cp .env.example .env
```

Completa en `.env`:

| Variable | Valor en producción |
|---|---|
| `OPENROUTER_API_KEY` | tu clave |
| `GOOGLE_CLIENT_ID` | el ID de cliente de OAuth |
| `SESSION_SECRET` | `openssl rand -hex 32` |
| `COOKIE_SECURE` | `true` (solo funciona servido por HTTPS) |
| `POSTGRES_PASSWORD` | una contraseña propia (la base solo se publica en `127.0.0.1`) |
| `ALLOWED_EMAILS` o `ALLOWED_EMAIL_DOMAINS` | quién puede entrar; vacío = cualquier cuenta de Google |

`.env` no se versiona: créalo directamente en el servidor.

## 3. Levantar

```bash
docker compose up -d --build     # la primera vez descarga bge-m3
docker compose ps
curl -s 127.0.0.1:8080/api/health
```

Por defecto `web` escucha solo en `127.0.0.1:8080` (variables `WEB_BIND` y `WEB_PORT`), así que desde fuera no es accesible sin el proxy.

## 4. Proxy inverso con HTTPS

### Apache

Módulos: `proxy`, `proxy_http`, `headers`, `ssl`. Ejemplo de *virtual host* (los certificados, por ejemplo con Certbot):

```apache
<VirtualHost *:443>
    ServerName chat.tu-dominio.com
    # SSLEngine on + certificados de Let's Encrypt

    ProxyPreserveHost On
    RequestHeader set X-Forwarded-Proto "https"
    ProxyPass        / http://127.0.0.1:8080/ timeout=300
    ProxyPassReverse / http://127.0.0.1:8080/

    # Respuestas en streaming (SSE): sin compresión ni acumulación en /api
    SetEnvIf Request_URI "^/api/" no-gzip=1
</VirtualHost>
```

### Caddy (alternativa, con HTTPS automático)

```
chat.tu-dominio.com {
    reverse_proxy 127.0.0.1:8080 {
        flush_interval -1
    }
}
```

Comprueba que el streaming llega por partes: la respuesta debe aparecer palabra a palabra, no de golpe al final. Si llega de golpe, algún proxy está acumulando la respuesta.

## 5. Verificación posterior

1. Abre `https://tu-dominio` e inicia sesión con Google.
2. Sube un archivo pequeño y espera a que aparezcan las sugerencias.
3. Haz una pregunta y comprueba el streaming y las fuentes.
4. Con la sesión cerrada, `curl -i https://tu-dominio/api/files` debe responder 401.
5. `docker compose logs api` no debe mostrar errores de CSP, de base ni de OpenRouter.

## Actualizar

```bash
git pull
docker compose up -d --build
```

Verifica que los contenedores tienen el cambio (por ejemplo con `docker compose exec api grep -c "<texto nuevo>" dist/<archivo>.js`): una reconstrucción puede reutilizar capas de caché y dejar código viejo.

## Notas operativas

- **Los datos son efímeros:** los archivos vencen a la hora, así que no hace falta copia de seguridad de los fragmentos. Solo la tabla `users` es persistente; se recrea al volver a iniciar sesión.
- **Límites en memoria:** los límites por usuario se reinician con la API y no se comparten entre réplicas. Con una sola instancia basta; con varias habría que moverlos a Redis.
- **Seguridad pendiente de revisar:** `ALLOWED_EMAILS` vacío, límites de memoria/CPU de los contenedores y las demás limitaciones de [`SEGURIDAD.md`](SEGURIDAD.md).
