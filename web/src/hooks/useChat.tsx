import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { useFiles } from "@/hooks/useFiles";
import { ask, ApiError } from "@/lib/api";
import type { Chat, Message } from "@/types";

const MAX_CHATS = 30;
const uid = () => crypto.randomUUID();

function load(key: string): Chat[] {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "[]") as Chat[];
  } catch {
    return [];
  }
}

/** Ids de los archivos del usuario en los que se apoyó algún mensaje del chat. */
function filesUsedBy(chat: Chat): Set<string> {
  const ids = new Set<string>();
  for (const m of chat.messages) for (const s of m.sources ?? []) if (s.uploadId) ids.add(s.uploadId);
  return ids;
}

/**
 * Conversaciones guardadas en este navegador (localStorage), separadas por usuario.
 * Las respuestas con fuentes de archivos ya vencidos siguen mostrándose, pero esos archivos no se pueden volver a consultar.
 */
export function useChat() {
  const { user, expire } = useAuth();
  const { files, loaded } = useFiles();
  const storageKey = `rag:chats:${user?.id ?? "anon"}`;
  const [chats, setChats] = useState<Chat[]>(() => load(storageKey));
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(chats.slice(0, MAX_CHATS)));
    } catch {
      /* almacenamiento lleno o bloqueado: el chat sigue funcionando en memoria */
    }
  }, [chats, storageKey]);

  // Un chat que se apoyó en un archivo deja de tener sentido cuando el archivo ya no existe (eliminado o vencido):
  // no hay dónde volver a consultar.
  useEffect(() => {
    if (!loaded) return; // aún no se sabe qué archivos existen
    const live = new Set(files.map((f) => f.id));
    const orphaned = (c: Chat) => [...filesUsedBy(c)].some((id) => !live.has(id));
    const gone = chats.filter(orphaned);
    if (gone.length === 0) return;
    setChats((prev) => prev.filter((c) => !orphaned(c)));
    if (currentId && gone.some((c) => c.id === currentId)) setCurrentId(null);
    toast.info(
      gone.length === 1
        ? "Se eliminó 1 conversación porque su archivo ya no existe"
        : `Se eliminaron ${gone.length} conversaciones porque sus archivos ya no existen`,
    );
  }, [files, loaded, chats, currentId]);

  const current = useMemo(() => chats.find((c) => c.id === currentId) ?? null, [chats, currentId]);

  const patchMessage = useCallback((chatId: string, msgId: string, patch: (m: Message) => Message) => {
    setChats((prev) =>
      prev.map((c) =>
        c.id === chatId ? { ...c, updatedAt: Date.now(), messages: c.messages.map((m) => (m.id === msgId ? patch(m) : m)) } : c,
      ),
    );
  }, []);

  const send = useCallback(
    async (question: string, fileIds: string[]) => {
      if (busy) return;
      let chatId = currentId;
      const userMsg: Message = { id: uid(), role: "user", content: question };
      const botMsg: Message = { id: uid(), role: "assistant", content: "", stage: "searching" };

      if (!chatId || !chats.some((c) => c.id === chatId)) {
        chatId = uid();
        const chat: Chat = { id: chatId, title: question.slice(0, 60), updatedAt: Date.now(), messages: [userMsg, botMsg] };
        setChats((prev) => [chat, ...prev]);
        setCurrentId(chatId);
      } else {
        const id = chatId;
        setChats((prev) =>
          prev
            .map((c) => (c.id === id ? { ...c, updatedAt: Date.now(), messages: [...c.messages, userMsg, botMsg] } : c))
            .sort((a, b) => b.updatedAt - a.updatedAt),
        );
      }

      const id = chatId;
      const abort = new AbortController();
      abortRef.current = abort;
      setBusy(true);
      try {
        await ask(
          question,
          { fileIds },
          {
            onSources: (sources) => patchMessage(id, botMsg.id, (m) => ({ ...m, sources, stage: "thinking" })),
            onToken: (text) => patchMessage(id, botMsg.id, (m) => ({ ...m, content: m.content + text, stage: "writing" })),
            onReplace: (text) => patchMessage(id, botMsg.id, (m) => ({ ...m, content: text, sources: [], stage: "done" })),
            onDone: (model) => patchMessage(id, botMsg.id, (m) => ({ ...m, model, stage: "done" })),
            onError: (error) => patchMessage(id, botMsg.id, (m) => ({ ...m, error, stage: "done" })),
          },
          abort.signal,
        );
        patchMessage(id, botMsg.id, (m) => (m.stage === "done" ? m : { ...m, stage: "done" }));
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return expire();
        if ((e as Error).name === "AbortError") {
          patchMessage(id, botMsg.id, (m) => ({ ...m, stage: "done" }));
        } else {
          const message = e instanceof Error ? e.message : "No se pudo obtener la respuesta";
          patchMessage(id, botMsg.id, (m) => ({ ...m, error: message, stage: "done" }));
          if (e instanceof ApiError && e.status === 429) toast.warning(message);
        }
      } finally {
        setBusy(false);
        abortRef.current = null;
      }
    },
    [busy, chats, currentId, expire, patchMessage],
  );

  const stop = useCallback(() => abortRef.current?.abort(), []);
  const newChat = useCallback(() => setCurrentId(null), []);
  const openChat = useCallback((id: string) => setCurrentId(id), []);
  const deleteChat = useCallback(
    (id: string) => {
      setChats((prev) => prev.filter((c) => c.id !== id));
      if (id === currentId) setCurrentId(null);
    },
    [currentId],
  );
  const clearAll = useCallback(() => {
    setChats([]);
    setCurrentId(null);
  }, []);

  return { chats, current, currentId, busy, send, stop, newChat, openChat, deleteChat, clearAll };
}
