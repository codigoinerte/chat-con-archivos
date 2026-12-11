import type { NextFunction, Request, Response } from "express";
import { Router } from "express";
import { OAuth2Client } from "google-auth-library";
import { SignJWT, jwtVerify } from "jose";
import { config } from "./config";
import { pool } from "./db";

export interface SessionUser {
  id: number;
  email: string;
  name: string | null;
  picture: string | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: SessionUser;
    }
  }
}

const COOKIE = "sid";
const secret = new TextEncoder().encode(config.sessionSecret);
const google = new OAuth2Client(config.googleClientId || undefined);

function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return undefined;
}

async function signSession(user: SessionUser): Promise<string> {
  return new SignJWT({ email: user.email, name: user.name, picture: user.picture })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(user.id))
    .setIssuedAt()
    .setExpirationTime(`${config.sessionDays}d`)
    .sign(secret);
}

async function readSession(req: Request): Promise<SessionUser | null> {
  const token = readCookie(req, COOKIE);
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret, { algorithms: ["HS256"] });
    return {
      id: Number(payload.sub),
      email: String(payload.email),
      name: (payload.name as string | null) ?? null,
      picture: (payload.picture as string | null) ?? null,
    };
  } catch {
    return null;
  }
}

function setSessionCookie(res: Response, token: string | null) {
  const attrs = ["Path=/", "HttpOnly", "SameSite=Lax"];
  if (config.cookieSecure) attrs.push("Secure");
  if (token) attrs.push(`Max-Age=${config.sessionDays * 86400}`);
  else attrs.push("Max-Age=0");
  res.append("Set-Cookie", `${COOKIE}=${token ? encodeURIComponent(token) : ""}; ${attrs.join("; ")}`);
}

function isAllowed(email: string): boolean {
  const e = email.toLowerCase();
  if (config.allowedEmails.length === 0 && config.allowedDomains.length === 0) return true;
  return config.allowedEmails.includes(e) || config.allowedDomains.includes(e.split("@")[1] ?? "");
}

/** Exige sesión válida y deja el usuario en req.user. */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const user = await readSession(req);
  if (!user) return res.status(401).json({ error: "Inicia sesión con Google para continuar" });
  req.user = user;
  next();
}

/**
 * Defensa extra contra CSRF (además de SameSite=Lax): en peticiones que modifican datos,
 * si el navegador envía Origin, debe coincidir con el host por el que se accedió.
 */
export function sameOriginOnly(req: Request, res: Response, next: NextFunction) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (!origin) return next(); // curl y clientes que no son navegadores
  const host = String(req.headers["x-forwarded-host"] ?? req.headers.host ?? "");
  try {
    if (new URL(origin).host !== host) return res.status(403).json({ error: "Origen no permitido" });
  } catch {
    return res.status(403).json({ error: "Origen no válido" });
  }
  next();
}

export const authRouter = Router();

/** El front obtiene el client id de aquí (evita incrustarlo en el build). */
authRouter.get("/auth/config", (_req, res) => {
  res.json({ googleClientId: config.googleClientId || null });
});

authRouter.get("/me", async (req, res) => {
  const user = await readSession(req);
  if (!user) return res.status(401).json({ error: "No autenticado" });
  res.json({ user });
});

/** Recibe el ID token de Google Identity Services, lo verifica y abre sesión. */
authRouter.post("/auth/google", async (req, res) => {
  if (!config.googleClientId) return res.status(503).json({ error: "El servidor no tiene GOOGLE_CLIENT_ID configurado" });
  const credential = (req.body as { credential?: unknown })?.credential;
  if (typeof credential !== "string" || credential.length > 4096) {
    return res.status(400).json({ error: "Falta la credencial de Google" });
  }

  let payload;
  try {
    const ticket = await google.verifyIdToken({ idToken: credential, audience: config.googleClientId });
    payload = ticket.getPayload();
  } catch {
    return res.status(401).json({ error: "Credencial de Google no válida" });
  }
  if (!payload?.sub || !payload.email || !payload.email_verified) {
    return res.status(401).json({ error: "La cuenta de Google no tiene un correo verificado" });
  }
  if (!isAllowed(payload.email)) {
    return res.status(403).json({ error: "Esta cuenta no está autorizada para usar la aplicación" });
  }

  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO users (google_sub, email, name, picture)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (google_sub) DO UPDATE
       SET email = EXCLUDED.email, name = EXCLUDED.name, picture = EXCLUDED.picture, last_login_at = now()
     RETURNING id`,
    [payload.sub, payload.email, payload.name ?? null, payload.picture ?? null],
  );
  const user: SessionUser = {
    id: Number(rows[0].id),
    email: payload.email,
    name: payload.name ?? null,
    picture: payload.picture ?? null,
  };
  setSessionCookie(res, await signSession(user));
  res.json({ user });
});

authRouter.post("/auth/logout", (_req, res) => {
  setSessionCookie(res, null);
  res.json({ ok: true });
});
