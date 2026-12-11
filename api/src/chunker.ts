import { stripInvisible } from "./guard";
import type { Page } from "./extract";

export interface ChunkOut {
  article: string | null;
  page: number | null;
  content: string;
}

const MAX_CHARS = 1500;
const OVERLAP = 200;

// «Artículo 18.-», «Art. 150°», «ARTÍCULO 1.» ...
const ARTICLE_RE = /(?=\b(?:Art[ií]culo|ART[IÍ]CULO|Art\.)\s+\d+[A-Z]?\s*[º°]?\s*[.\-–:])/g;
const ARTICLE_NUM_RE = /^(?:Art[ií]culo|ART[IÍ]CULO|Art\.)\s+(\d+[A-Z]?)/;

function clean(text: string): string {
  // Se eliminan caracteres invisibles (p. ej. el bloque «tag» U+E0000) con los que se esconden instrucciones en un documento
  return stripInvisible(text.normalize("NFKC"))
    .replace(/-\n(\w)/g, "$1") // palabras cortadas al final de línea
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Parte un texto largo en ventanas de MAX_CHARS con solapamiento, cortando en espacios. */
function splitLong(text: string): string[] {
  if (text.length <= MAX_CHARS) return [text];
  const pieces: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + MAX_CHARS, text.length);
    if (end < text.length) {
      const space = text.lastIndexOf(" ", end);
      if (space > start + MAX_CHARS / 2) end = space;
    }
    const piece = text.slice(start, end).trim();
    if (piece) pieces.push(piece);
    if (end >= text.length) break;
    start = Math.max(end - OVERLAP, start + 1);
  }
  return pieces;
}

function pageAt(offset: number, offsets: { start: number; page: number | null }[]): number | null {
  let page: number | null = null;
  for (const o of offsets) {
    if (o.start <= offset) page = o.page;
    else break;
  }
  return page;
}

/** Une las páginas, recordando dónde empieza cada una para poder citar la página de cada fragmento. */
function joinPages(pages: Page[]): { text: string; offsets: { start: number; page: number | null }[] } {
  const offsets: { start: number; page: number | null }[] = [];
  let text = "";
  for (const p of pages) {
    offsets.push({ start: text.length, page: p.page });
    text += clean(p.text) + "\n\n";
  }
  return { text, offsets };
}

/**
 * Normas legales (≥3 «Artículo N»): un fragmento por artículo.
 * Cualquier otro documento: párrafos agrupados hasta ~MAX_CHARS.
 */
export function chunkPages(pages: Page[]): ChunkOut[] {
  const { text, offsets } = joinPages(pages);
  const articleStarts = [...text.matchAll(ARTICLE_RE)].map((m) => m.index ?? 0);
  return articleStarts.length >= 3 ? byArticle(text, offsets, articleStarts) : byParagraph(text, offsets);
}

function byArticle(text: string, offsets: { start: number; page: number | null }[], starts: number[]): ChunkOut[] {
  const bounds = starts[0] > 0 ? [0, ...starts] : [...starts];
  bounds.push(text.length);
  const out: ChunkOut[] = [];
  for (let i = 0; i < bounds.length - 1; i++) {
    const section = text.slice(bounds[i], bounds[i + 1]).trim();
    if (section.length < 40) continue;
    const num = ARTICLE_NUM_RE.exec(section)?.[1];
    const page = pageAt(bounds[i], offsets);
    for (const piece of splitLong(section)) out.push({ article: num ? `Artículo ${num}` : null, page, content: piece });
  }
  return out;
}

function byParagraph(text: string, offsets: { start: number; page: number | null }[]): ChunkOut[] {
  const out: ChunkOut[] = [];
  let buffer = "";
  let bufferStart = 0;
  let cursor = 0;

  const flush = () => {
    const content = buffer.trim();
    if (content.length >= 40) out.push({ article: null, page: pageAt(bufferStart, offsets), content });
    // El final del fragmento anterior se repite al inicio del siguiente para no perder contexto
    buffer = content.length > OVERLAP ? content.slice(content.lastIndexOf(" ", content.length - OVERLAP) + 1) : "";
  };

  for (const para of text.split(/\n{2,}/)) {
    const paraStart = text.indexOf(para, cursor);
    cursor = paraStart + para.length;
    const trimmed = para.trim();
    if (!trimmed) continue;
    for (const piece of splitLong(trimmed)) {
      if (buffer && buffer.length + piece.length + 2 > MAX_CHARS) flush();
      if (!buffer) bufferStart = paraStart;
      buffer += (buffer ? "\n\n" : "") + piece;
    }
  }
  flush();
  // flush() deja el solapamiento en buffer: si quedó solo eso, no es un fragmento nuevo
  return out;
}
