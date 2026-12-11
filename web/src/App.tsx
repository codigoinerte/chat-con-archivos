import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { LoginScreen } from "@/components/auth/LoginScreen";
import { Composer } from "@/components/chat/Composer";
import { EmptyState, PromptChips } from "@/components/chat/EmptyState";
import { HistorySheet } from "@/components/chat/HistorySheet";
import { MessageList } from "@/components/chat/MessageList";
import { FilesView } from "@/components/files/FilesView";
import { BottomNav, Sidebar, type View } from "@/components/layout/Sidebar";
import { Topbar } from "@/components/layout/Topbar";
import { AuthProvider, useAuth } from "@/hooks/useAuth";
import { useChat } from "@/hooks/useChat";
import { FilesProvider, useFiles } from "@/hooks/useFiles";
import { buildSuggestions } from "@/lib/suggestions";

function Workspace() {
  const { files, activeIds, loaded } = useFiles();
  const chat = useChat();
  const [view, setView] = useState<View>("chat");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [prefill, setPrefill] = useState<{ text: string; nonce: number; fileId?: string } | null>(null);
  const [composerKey, setComposerKey] = useState(0); // al cambiar, la caja de texto se vacía

  // La preferencia de alcance de versiones anteriores ya no se usa
  useEffect(() => localStorage.removeItem("rag:scope"), []);

  const send = useCallback(
    (question: string) => {
      setView("chat");
      // Solo se consultan los archivos listos y activados
      void chat.send(question, activeIds);
    },
    [chat, activeIds],
  );

  const nav = {
    view,
    onView: setView,
    onNewChat: () => {
      chat.newChat();
      setView("chat");
    },
    onHistory: () => setHistoryOpen(true),
    fileCount: files.length,
  };

  const pick = (text: string, fileId?: string) => setPrefill({ text, nonce: Date.now(), fileId });
  const empty = !chat.current || chat.current.messages.length === 0;
  const noFilesHint = activeIds.length === 0;
  // Sugerencias generadas a partir de los archivos activos
  const suggestions = useMemo(() => buildSuggestions(files, activeIds), [files, activeIds]);

  // Si se elimina (o vence) el último archivo: se corta cualquier respuesta en curso, se vuelve a un chat nuevo
  // (la conversación anterior sigue en el historial) y se vacía la caja de texto.
  const prevCount = useRef(0);
  const { stop, newChat } = chat;
  useEffect(() => {
    if (loaded && prevCount.current > 0 && files.length === 0) {
      stop();
      newChat();
      setPrefill(null);
      setComposerKey((k) => k + 1);
    }
    prevCount.current = files.length;
  }, [files.length, loaded, stop, newChat]);

  return (
    <div className="flex h-dvh p-2 sm:p-4">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 sm:flex-row">
        <Sidebar {...nav} />

        <main className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border bg-white shadow-sm">
          <Topbar view={view} onHistory={() => setHistoryOpen(true)} />

          {view === "files" ? (
            <div className="flex-1 overflow-y-auto">
              <FilesView />
            </div>
          ) : (
            <>
              <div className="flex-1 overflow-y-auto">
                {empty ? <EmptyState suggestions={suggestions} onPick={pick} onUpload={() => setView("files")} /> : <MessageList messages={chat.current!.messages} />}
              </div>

              <div className="mx-auto w-full max-w-3xl px-3 pt-2 pb-2 sm:px-4 sm:pb-4">
                {noFilesHint && !empty && (
                  <p className="mb-2 text-center text-xs text-amber-800">
                    No tienes ningún archivo activo. Sube uno con el clip o actívalo en «Mis archivos».
                  </p>
                )}
                <Composer
                  key={composerKey}
                  busy={chat.busy}
                  onSend={send}
                  onStop={chat.stop}
                  onOpenFiles={() => setView("files")}
                  prefill={prefill}
                />
                <p className="mt-1.5 text-center text-[10px] leading-snug text-muted-foreground sm:mt-2 sm:text-[11px]">
                  Respuestas generadas con IA a partir de tus documentos. Verifica los datos importantes; no es asesoría legal.
                </p>
              </div>
              {empty && <PromptChips suggestions={suggestions} onPick={pick} />}
            </>
          )}
        </main>
        <BottomNav {...nav} />
      </div>

      <HistorySheet
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        chats={chat.chats}
        currentId={chat.currentId}
        onOpen={(id) => {
          chat.openChat(id);
          setView("chat");
        }}
        onDelete={chat.deleteChat}
        onClear={chat.clearAll}
      />
    </div>
  );
}

function Gate() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex h-dvh items-center justify-center text-muted-foreground">
        <Loader2 className="size-6 animate-spin" aria-label="Cargando" />
      </div>
    );
  }
  if (!user) return <LoginScreen />;
  // key = id de usuario: al cambiar de cuenta se descarta todo el estado anterior (chats, archivos)
  return (
    <FilesProvider key={user.id}>
      <Workspace />
    </FilesProvider>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Gate />
    </AuthProvider>
  );
}
