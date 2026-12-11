import type { FileItem, Source, User } from "@/types";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, body.error ?? `Error ${res.status}`);
  return body as T;
}

const json = (data: unknown): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(data),
});

export const api = {
  config: () => request<{ googleClientId: string | null }>("/auth/config"),
  me: () => request<{ user: User }>("/me"),
  loginWithGoogle: (credential: string) => request<{ user: User }>("/auth/google", json({ credential })),
  logout: () => request<{ ok: true }>("/auth/logout", { method: "POST" }),

  listFiles: () => request<{ now: string; ttlMinutes: number; files: FileItem[] }>("/files"),
  uploadFile: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<{ file: FileItem }>("/files", { method: "POST", body: form });
  },
  deleteFile: (id: string) => request<{ ok: true }>(`/files/${id}`, { method: "DELETE" }),
};

export interface AskHandlers {
  onSources: (sources: Source[]) => void;
  onToken: (text: string) => void;
  /** El servidor bloqueó la respuesta en curso y la reemplaza por un mensaje fijo. */
  onReplace: (text: string) => void;
  onDone: (model: string | null) => void;
  onError: (message: string) => void;
}

/** Llama a POST /api/ask y lee la respuesta SSE (fetch + ReadableStream, porque EventSource no admite POST). */
export async function ask(
  question: string,
  options: { fileIds?: string[] },
  handlers: AskHandlers,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch("/api/ask", { ...json({ question, ...options }), signal });
  if (!res.ok || !res.body) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(res.status, body.error ?? `Error ${res.status}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    // Los eventos SSE se separan con una línea en blanco
    let sep: number;
    while ((sep = buffer.indexOf("\n\n")) !== -1) {
      const raw = buffer.slice(0, sep);
      buffer = buffer.slice(sep + 2);
      const event = /^event: (.+)$/m.exec(raw)?.[1];
      const data = /^data: (.+)$/m.exec(raw)?.[1];
      if (!event || !data) continue;
      const payload = JSON.parse(data);

      if (event === "sources") handlers.onSources(payload);
      else if (event === "token") handlers.onToken(payload.text);
      else if (event === "replace") handlers.onReplace(payload.text);
      else if (event === "done") handlers.onDone(payload.model);
      else if (event === "error") handlers.onError(payload.message);
    }
  }
}
