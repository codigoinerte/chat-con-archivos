import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Orb } from "@/components/layout/Orb";
import { useAuth } from "@/hooks/useAuth";
import { api } from "@/lib/api";

interface GoogleId {
  initialize: (cfg: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: string }) => void;
  renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

const GSI_SRC = "https://accounts.google.com/gsi/client";

function loadGsi(): Promise<void> {
  if (window.google?.accounts) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GSI_SRC}"]`);
    const script = existing ?? Object.assign(document.createElement("script"), { src: GSI_SRC, async: true, defer: true });
    script.addEventListener("load", () => resolve());
    script.addEventListener("error", () => reject(new Error("No se pudo cargar Google Identity Services")));
    if (!existing) document.head.appendChild(script);
  });
}

export function LoginScreen() {
  const { login } = useAuth();
  const buttonRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "no-client" | "error">("loading");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { googleClientId } = await api.config();
        if (!googleClientId) return !cancelled && setStatus("no-client");
        await loadGsi();
        if (cancelled || !buttonRef.current) return;
        window.google!.accounts.id.initialize({
          client_id: googleClientId,
          callback: (r) => login(r.credential).catch((e: Error) => toast.error(e.message)),
        });
        window.google!.accounts.id.renderButton(buttonRef.current, {
          theme: "outline",
          size: "large",
          shape: "pill",
          text: "continue_with",
          locale: "es",
          width: 300,
        });
        setStatus("ready");
      } catch {
        if (!cancelled) setStatus("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [login]);

  return (
    <div className="flex min-h-dvh items-center justify-center p-4">
      <div className="relative w-full max-w-md overflow-hidden rounded-3xl border bg-white p-10 text-center shadow-xl shadow-black/5">
        <div className="pointer-events-none absolute -top-24 left-1/2 size-64 -translate-x-1/2 rounded-full bg-indigo-200/50 blur-3xl" />
        <div className="relative flex flex-col items-center">
          <div className="relative">
            <div className="absolute inset-0 -m-3 rounded-full bg-indigo-100/70" />
            <Orb className="relative size-16" float />
          </div>
          <h1 className="mt-8 text-2xl font-semibold tracking-tight">Chat con tus archivos</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Sube tus propios documentos y haz preguntas sobre su contenido. Inicia sesión para continuar.
          </p>

          <div className="mt-8 flex min-h-11 w-full justify-center">
            <div ref={buttonRef} />
            {status === "loading" && <span className="text-sm text-muted-foreground">Cargando…</span>}
          </div>

          {status === "no-client" && (
            <p className="mt-4 rounded-lg bg-amber-50 p-3 text-left text-xs text-amber-900">
              Falta configurar <code className="font-semibold">GOOGLE_CLIENT_ID</code> en el archivo <code>.env</code> del
              servidor. Mira el README (sección «Cuentas con Google»).
            </p>
          )}
          {status === "error" && (
            <p className="mt-4 text-sm text-destructive">No se pudo cargar el inicio de sesión de Google. Revisa tu conexión.</p>
          )}
          <p className="mt-6 text-xs text-muted-foreground">
            Tus archivos se eliminan automáticamente a la hora de subirlos.
          </p>
        </div>
      </div>
    </div>
  );
}
