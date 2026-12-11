import { config } from "./config";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface StreamChunk {
  model: string;
  text: string;
}

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
// Errores por los que vale la pena probar el siguiente modelo gratuito
const RETRYABLE = new Set([404, 408, 429, 500, 502, 503, 504]);

/**
 * Pide una respuesta en streaming a OpenRouter (API compatible con OpenAI).
 * Si un modelo falla ANTES de emitir texto (límite, modelo retirado, caída),
 * prueba el siguiente de config.llmModels.
 */
export async function* streamChat(messages: ChatMessage[], signal?: AbortSignal): AsyncGenerator<StreamChunk> {
  if (!config.openRouterKey) throw new Error("Falta OPENROUTER_API_KEY en .env");

  let lastError = "";
  for (const model of config.llmModels) {
    const res = await fetch(OPENROUTER_URL, {
      method: "POST",
      signal,
      headers: {
        authorization: `Bearer ${config.openRouterKey}`,
        "content-type": "application/json",
        "x-title": "chat-con-archivos",
      },
      body: JSON.stringify({ model, messages, stream: true, temperature: config.llmTemperature }),
    });

    if (!res.ok || !res.body) {
      lastError = `${model} → HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`;
      console.warn(`[llm] ${lastError}`);
      if (RETRYABLE.has(res.status)) continue;
      throw new Error(lastError);
    }

    // Algunos modelos con "razonamiento" gastan los tokens pensando y responden vacío:
    // si no emitió texto, se prueba el siguiente en vez de devolver una respuesta en blanco.
    let emitted = false;
    for await (const chunk of parseSse(res.body, model)) {
      emitted = true;
      yield chunk;
    }
    if (emitted) return;
    lastError = `${model} → respondió sin contenido`;
    console.warn(`[llm] ${lastError}`);
  }
  throw new Error(`Ningún modelo respondió. Último error: ${lastError}`);
}

/** Lee el stream SSE de OpenRouter y devuelve solo el texto de la respuesta. */
async function* parseSse(body: ReadableStream<Uint8Array>, model: string): AsyncGenerator<StreamChunk> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let newline: number;
    while ((newline = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line.startsWith("data:")) continue; // comentarios como ": OPENROUTER PROCESSING"
      const data = line.slice(5).trim();
      if (data === "[DONE]") return;

      const json = JSON.parse(data) as {
        error?: { message?: string };
        choices?: { delta?: { content?: string | null } }[];
      };
      if (json.error) throw new Error(`OpenRouter: ${json.error.message ?? "error desconocido"}`);
      const text = json.choices?.[0]?.delta?.content;
      if (text) yield { model, text };
    }
  }
}
