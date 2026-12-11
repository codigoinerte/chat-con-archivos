import { config } from "./config";

/** Embeddings de uno o varios textos con Ollama (local y gratuito). */
export async function embedMany(texts: string[]): Promise<number[][]> {
  const res = await fetch(`${config.ollamaUrl}/api/embed`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: config.embedModel, input: texts }),
  });
  if (!res.ok) {
    throw new Error(`Ollama respondió ${res.status}: ${await res.text()}`);
  }
  const data = (await res.json()) as { embeddings: number[][] };
  return data.embeddings;
}

export async function embed(text: string): Promise<number[]> {
  return (await embedMany([text]))[0];
}

export function toPgVector(v: number[]): string {
  return `[${v.join(",")}]`;
}
