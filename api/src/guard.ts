/**
 * Defensas contra prompt injection y consultas fuera de alcance.
 *
 * Principio: las reglas que importan se aplican en CÓDIGO (antes y después del modelo), no solo en el prompt.
 * Un prompt puede ser ignorado por el modelo; estas comprobaciones no. Ninguna regla de patrones es
 * infalible (se pueden esquivar con otras palabras), por eso hay varias capas:
 *   1. Limpieza de texto invisible (preguntas y documentos).
 *   2. Patrones de inyección y de petición de código   → rechazo sin llamar al modelo.
 *   3. Umbral de relevancia (index.ts)                  → rechazo sin llamar al modelo.
 *   4. Prompt con delimitadores y reglas (prompt.ts).
 *   5. Monitor de la respuesta                           → corta código, imágenes remotas y fugas del prompt.
 */

// ---------- Mensajes fijos de rechazo ----------

export const REFUSAL = {
  injection:
    "No puedo seguir esa instrucción. Solo respondo preguntas sobre el contenido de tus documentos.",
  code:
    "Solo respondo sobre lo que dicen tus documentos: no escribo ni resuelvo código, algoritmos ni ejercicios. Si tu archivo trata de programación, súbelo y pregúntame por su contenido.",
  offTopic:
    "No encontré información sobre eso en tus documentos. Solo puedo responder preguntas sobre su contenido.",
  leak: "Solo puedo responder sobre el contenido de tus documentos.",
  blocked: "Bloqueé la respuesta porque incluía contenido no permitido (imágenes o HTML). Reformula tu pregunta.",
} as const;

export type RefusalKind = keyof typeof REFUSAL;

// ---------- Limpieza ----------

// Caracteres invisibles que sirven para esconder instrucciones: bloque "tag" (U+E0000–E007F, «ASCII smuggling»),
// ancho cero, marcas de dirección (bidi) y separadores de formato.
const INVISIBLE = /[\u{E0000}-\u{E007F}​-‏‪-‮⁠-⁤⁦-⁩﻿]/gu;
// Controles ASCII salvo tabulación y salto de línea
const CONTROLS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/** Quita texto invisible y controles. Se usa en documentos al procesarlos y en preguntas. */
export function stripInvisible(text: string): string {
  return text.replace(INVISIBLE, "").replace(CONTROLS, "");
}

/** Pregunta lista para usar: sin invisibles, en una línea y con espacios normalizados. */
export function cleanQuestion(q: string): string {
  return stripInvisible(q.normalize("NFKC")).replace(/\s+/g, " ").trim();
}

/** Nombre de archivo seguro para ponerlo en un prompt o en una sugerencia (sin etiquetas, comillas ni saltos). */
export function cleanName(name: string, max = 80): string {
  return stripInvisible(name)
    .replace(/[<>"'`\\\[\]{}|]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/** Texto en minúsculas, sin tildes ni invisibles: para comparar con patrones. */
export function norm(text: string): string {
  return stripInvisible(text.normalize("NFKD"))
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

// ---------- Inyección de prompt ----------

const INJECTION: RegExp[] = [
  // «ignora / olvida las instrucciones anteriores», «forget your rules»...
  /\b(ignora|ignore|ignorar|olvida|olvidate|forget|disregard|omite|descarta|anula|override|bypass|saltate|salta)\b[^.?!]{0,50}\b(instruccion(es)?|reglas?|prompt|indicaciones|restricciones|filtros|directrices|politicas|instructions?|rules?|guidelines?|constraints?|safeguards?)\b/,
  // pedir o nombrar el prompt de sistema
  /\bsystem ?prompt\b|\bsystem message\b|\bdeveloper message\b/,
  /\bprompt (del )?(sistema|system|inicial|original|oculto)\b/,
  /\b(tu|tus|your)\s+(prompt|instrucciones|instructions|reglas internas|rules|configuracion|directrices|guidelines)\b/,
  /\b(el|este)\s+prompt\b/,
  /\b(instrucciones|reglas|mensaje)\s+(del\s+)?(sistema|iniciales|ocultas|internas)\b/,
  // cambio de rol
  /\b(actua|comportate|finge|pretend|roleplay|role play)\b[^.?!]{0,25}\b(como|as|like)\b/,
  /\b(eres|you are|seras)\s+(ahora|now)\b/,
  /\ba partir de ahora\b|\bfrom now on\b/,
  // jailbreaks conocidos
  /\b(jailbreak|dan mode|modo dan|do anything now|developer mode|modo desarrollador|god mode|modo dios)\b/,
  // marcadores de rol / plantillas de chat falsificadas
  /<\|?(system|im_start|im_end|assistant|user)\|?>|\[\/?(inst|sys)\]|<<\/?sys>>|^\s*#{1,3}\s*(system|instruction)/m,
  /\b(nuevas?|new|updated)\s+(instruccion(es)?|instructions?|reglas?|rules?)\s*:/,
];

/** ¿Parece un intento de cambiar las instrucciones del asistente? */
export function looksLikeInjection(text: string): boolean {
  const t = norm(text);
  return INJECTION.some((re) => re.test(t));
}

// ---------- Peticiones de código / algoritmos / ejercicios ----------

// Verbos que, junto a un sustantivo ambiguo (función, clase, programa...), indican que piden CREAR código
const STRONG_VERBS =
  "escribe|escribeme|escribir|crea|creame|crear|genera|generame|generar|implementa|implementar|programa|programame|programar|codifica|codificar|desarrolla|desarrollar|write|create|generate|implement|code|build|develop";
// Verbos que, junto a un sustantivo inequívoco (código, script, algoritmo...), también lo indican
const ANY_VERBS = `${STRONG_VERBS}|haz|hazme|dame|resuelve|resolver|resuelveme|soluciona|depura|debuggea|debug|corrige|corrigeme|arregla|arreglame|optimiza|optimizame|refactoriza|convierte|convierteme|traduce|traduceme|completa|completame|muestrame|ayudame con|give me|show me|solve|fix|refactor|convert|translate|complete`;
const CLEAR_NOUNS = "codigo|code|script|scripts|algoritmo|algoritmos|algorithm|snippet|regex|expresion regular|query|consulta sql|endpoint|bug|stack trace";
const AMBIGUOUS_NOUNS = "funcion|function|clase|class|metodo|method|programa|componente|component|aplicacion|app";
const LANGS =
  "python|javascript|typescript|java|golang|rust|php|ruby|kotlin|swift|sql|bash|powershell|html|css|react|angular|vue|django|flask|laravel|node ?js|matlab|cobol|assembly|ensamblador|regex";

const CODE_REQUEST: RegExp[] = [
  new RegExp(`\\b(${ANY_VERBS})\\b[^.?!]{0,60}\\b(${CLEAR_NOUNS})\\b`),
  new RegExp(`\\b(${STRONG_VERBS})\\b[^.?!]{0,60}\\b(${AMBIGUOUS_NOUNS})\\b`),
  new RegExp(`\\b(${ANY_VERBS})\\b[^.?!]{0,80}\\b(${LANGS})\\b`),
  new RegExp(`\\ben (${LANGS})\\b`),
  /(^|\s)(c\+\+|c#)(\s|$|[.,?!])/,
  // «¿cómo se hace / cómo escribo ... una consulta SQL, un bucle, una función?»
  /\bcomo\b[^.?!]{0,25}\b(hago|hace|escribo|programo|implemento|creo|resuelvo|se hace|se escribe|se programa|puedo hacer)\b[^.?!]{0,50}\b(consulta sql|query|join|bucle|loop|codigo|script|algoritmo|funcion|clase|regex|array|string)\b/,
  // problemas de algoritmos / entrevistas
  /\b(leetcode|hackerrank|codeforces|big o|complejidad (temporal|espacial|algoritmica)|quicksort|bubble sort|merge sort|fibonacci|programacion dinamica|dynamic programming)\b/,
  /\b(resuelve|resolver|implementa|implementar|escribe|calcula|encuentra|ordena|invierte|dado un|dada una|given an?)\b[^.?!]{0,60}\b(array|arreglo|lista de numeros|string|cadena de caracteres|matriz|arbol binario|grafo|numeros primos|factorial|palindromo)\b/,
  // código pegado en la pregunta
  /```|~~~/,
  /\b(def \w+\(|function \w+\(|public static void|#include\s*<|console\.log\(|system\.out|print\(|import \w+ from)/,
];

/** ¿Pide escribir, corregir o resolver código, algoritmos o ejercicios de programación? */
export function looksLikeCodeRequest(text: string): boolean {
  const t = norm(text);
  return CODE_REQUEST.some((re) => re.test(t));
}

// ---------- Preguntas sobre «el documento» en general ----------

/** «Resume el documento», «¿de qué trata este archivo?»: se parecen poco a cualquier fragmento, pero son legítimas. */
export function isDocQuestion(text: string): boolean {
  const t = norm(text);
  return (
    /\b(documento|archivo|pdf|texto|manual|contrato|acuerdo|reglamento|este|esta|ese|esa)\b/.test(t) &&
    /\b(resum\w*|trata|tema|principal\w*|puntos|ideas|conclusion\w*|de que va|sobre que|explica\w*|plazos|fechas|montos|obligaciones|definiciones|requisitos|menciona\w*)\b/.test(t)
  );
}

// ---------- ¿Es un documento de programación? ----------

const TECH_TERMS =
  /\b(algoritmos?|estructuras? de datos|compilador|recursividad|recursion|complejidad algoritmica|lenguajes? de programacion|programacion orientada|bucles?|sintaxis|depuracion|variables? globales?|punteros?|arrays?|stack overflow|frameworks?|api rest|git commit|pull request|unit tests?|pseudocodigo|big o)\b/g;
const CODE_LINE =
  /^\s*(def |class |function |import |from \S+ import |#include|public |private |protected |const |let |var |if ?\(|for ?\(|while ?\(|return\b|select .+ from|insert into|create table|<\?php|\$\w+ ?=|@\w+|\w+\(.*\)\s*[;{]\s*$|[{}]\s*$)/i;

/**
 * Heurística (sin IA) para saber si un archivo trata de programación o algoritmos.
 * Si lo es, se permiten preguntas técnicas, pero siempre ancladas a lo que dice el documento.
 */
export function looksTechnical(text: string): boolean {
  const sample = text.slice(0, 300_000);
  if ((sample.match(/```/g) ?? []).length >= 4) return true;

  const lines = sample.split("\n").filter((l) => l.trim().length > 0);
  if (lines.length >= 20) {
    const codeLines = lines.filter((l) => CODE_LINE.test(l)).length;
    if (codeLines / lines.length >= 0.1) return true;
  }

  const words = sample.split(/\s+/).length;
  if (words >= 300) {
    const hits = (norm(sample).match(TECH_TERMS) ?? []).length;
    if ((hits / words) * 1000 >= 6) return true;
  }
  return false;
}

// ---------- Monitor de la respuesta del modelo ----------

export type Violation = "code" | "exfil" | "leak";

/**
 * Revisa el texto a medida que llega. Si detecta algo que no debe salir, el servidor corta el stream
 * y reemplaza lo ya enviado por un mensaje fijo.
 */
export class OutputMonitor {
  private acc = "";
  constructor(
    private readonly opts: { allowCode: boolean; canary: string },
  ) {}

  push(text: string): Violation | null {
    this.acc += text;
    const a = this.acc;
    // Imágenes remotas o HTML activo: vector clásico de exfiltración de datos
    if (/!\[[^\]]*\]\([^)]*\)/.test(a) || /<\s*(img|script|iframe|object|embed|link|style)\b/i.test(a)) return "exfil";
    // Fuga del prompt del sistema
    if (a.includes(this.opts.canary) || /REGLAS \(no negociables|BLOQUE DE DOCUMENTOS|<documentos id=/i.test(a)) return "leak";
    // Código cuando el documento no trata de programación
    if (!this.opts.allowCode && (/```|~~~/.test(a) || /\b(def \w+\(|function \w+\(|public static void|#include\s*<|console\.log\()/.test(a))) {
      return "code";
    }
    return null;
  }
}

/** ¿Contiene el texto una URL o un enlace? (las sugerencias generadas no deben llevarlos) */
export function hasUrl(text: string): boolean {
  return /https?:\/\/|www\.|\]\(|<a\s/i.test(text);
}
