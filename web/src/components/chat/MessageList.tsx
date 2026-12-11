import { useEffect, useRef } from "react";
import { AlertCircle } from "lucide-react";
import { AssistantLoader } from "@/components/chat/AssistantLoader";
import { Markdown } from "@/components/chat/Markdown";
import { Sources } from "@/components/chat/Sources";
import { Orb } from "@/components/layout/Orb";
import type { Message } from "@/types";

export function MessageList({ messages }: { messages: Message[] }) {
  const endRef = useRef<HTMLDivElement>(null);
  const last = messages[messages.length - 1];

  // Mantiene la vista al final mientras llegan los tokens
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [messages.length, last?.content.length, last?.stage]);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6">
      {messages.map((m) =>
        m.role === "user" ? (
          <div key={m.id} className="animate-rise flex justify-end">
            <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-neutral-900 px-4 py-2.5 text-[15px] text-white">
              {m.content}
            </div>
          </div>
        ) : (
          <div key={m.id} className="animate-rise">
            {m.stage !== "writing" && m.stage !== "done" && !m.content ? (
              <AssistantLoader stage={m.stage ?? "searching"} />
            ) : (
              <div className="flex items-start gap-3">
                <div className="flex size-8 shrink-0 items-center justify-center">
                  <Orb className="size-6" loading={m.stage === "writing"} />
                </div>
                <div className="min-w-0 flex-1 pt-0.5">
                  {m.content && <Markdown>{m.content}</Markdown>}
                  {m.error && (
                    <div role="alert" className="mt-2 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                      <AlertCircle className="mt-0.5 size-4 shrink-0" />
                      <span>{m.error}</span>
                    </div>
                  )}
                  {m.sources && <Sources sources={m.sources} />}
                  {m.model && <div className="mt-2 text-[11px] text-muted-foreground/70">modelo: {m.model}</div>}
                </div>
              </div>
            )}
          </div>
        ),
      )}
      <div ref={endRef} />
    </div>
  );
}
