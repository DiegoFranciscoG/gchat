/** Utilidades de texto: limpieza, identificadores estables y escape para HTML. */

const CONTROL =
  // biome-ignore lint/suspicious/noControlCharactersInRegex: el objetivo es quitar caracteres de control.
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g;

/**
 * Quita caracteres de control y marcas invisibles de dirección (se usan para esconder
 * instrucciones a los modelos de IA dentro de textos), colapsa espacios y corta el largo.
 */
export function limpiar(texto: string, max: number): string {
  return texto
    .normalize("NFC")
    .replace(CONTROL, "")
    .replace(/[ \t]+/g, " ")
    .trim()
    .slice(0, max);
}

export function slug(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/ñ/g, "n")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/** FNV-1a de 64 bits en hex: id corto, estable y síncrono (sirve igual en Node y en Workers). */
export function huella(texto: string): string {
  let h = 0xcbf29ce484222325n;
  const bytes = new TextEncoder().encode(texto);
  for (const b of bytes) {
    h ^= BigInt(b);
    h = (h * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return h.toString(16).padStart(16, "0");
}

export function escaparHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** JSON dentro de <script type="application/ld+json">: evita cerrar la etiqueta desde los datos. */
export function jsonParaScript(valor: unknown): string {
  return JSON.stringify(valor)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export function esUrlHttps(s: string): boolean {
  try {
    const u = new URL(s);
    return u.protocol === "https:" && u.username === "" && u.password === "";
  } catch {
    return false;
  }
}
