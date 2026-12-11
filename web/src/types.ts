export interface User {
  id: number;
  email: string;
  name: string | null;
  picture: string | null;
}


export interface QuickAction {
  title: string;
  question: string;
}

/** Sugerencias generadas a partir del contenido de un archivo (null mientras se generan). */
export interface FileSuggestions {
  actions: QuickAction[];
  prompts: string[];
}

export interface FileItem {
  id: string;
  filename: string;
  sizeBytes: number;
  status: "processing" | "ready" | "failed";
  error: string | null;
  chunkCount: number;
  suggestions: FileSuggestions | null;
  createdAt: string;
  expiresAt: string;
}

export interface Source {
  id: number;
  document: string;
  article: string | null;
  page: number | null;
  score: number;
  /** Archivo del que salió el fragmento. Ausente en chats guardados antes de este cambio. */
  uploadId?: string | null;
  preview: string;
}

/** searching: buscando fragmentos · thinking: esperando al modelo · writing: llegando texto · done */
export type Stage = "searching" | "thinking" | "writing" | "done";

export interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: Source[];
  model?: string | null;
  error?: string;
  stage?: Stage;
}

export interface Chat {
  id: string;
  title: string;
  updatedAt: number;
  messages: Message[];
}
