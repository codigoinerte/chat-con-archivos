import mammoth from "mammoth";

// pdf-parse 1.1.1: se importa el módulo interno porque el index.js ejecuta un código de prueba al cargarse
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdfParse = require("pdf-parse/lib/pdf-parse.js") as (
  data: Buffer,
  options?: { pagerender?: (page: any) => Promise<string> }, // eslint-disable-line @typescript-eslint/no-explicit-any
) => Promise<{ text: string }>;

export interface Page {
  page: number | null;
  text: string;
}

export const SUPPORTED_EXTENSIONS = ["pdf", "txt", "md", "docx"] as const;
export type SupportedExtension = (typeof SUPPORTED_EXTENSIONS)[number];

export function extensionOf(filename: string): string {
  return filename.split(".").pop()?.toLowerCase() ?? "";
}

/** Extrae el texto por páginas (solo los PDF tienen páginas reales). */
export async function extractPages(buffer: Buffer, ext: string): Promise<Page[]> {
  switch (ext) {
    case "pdf": {
      if (buffer.subarray(0, 5).toString("latin1") !== "%PDF-") throw new Error("El archivo no es un PDF válido");
      const pages: string[] = [];
      await pdfParse(buffer, {
        // Se llama una vez por página, en orden: guardamos el texto de cada una
        pagerender: async (pageData) => {
          const content = await pageData.getTextContent();
          let lastY: number | undefined;
          let text = "";
          for (const item of content.items as { str: string; transform: number[] }[]) {
            text += lastY === undefined || lastY === item.transform[5] ? item.str : "\n" + item.str;
            lastY = item.transform[5];
          }
          pages.push(text);
          return text;
        },
      });
      return pages.map((text, i) => ({ page: i + 1, text }));
    }
    case "docx": {
      const { value } = await mammoth.extractRawText({ buffer });
      return [{ page: null, text: value }];
    }
    case "txt":
    case "md":
      return [{ page: null, text: buffer.toString("utf8") }];
    default:
      throw new Error(`Formato no soportado: .${ext}`);
  }
}
