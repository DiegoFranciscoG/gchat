/**
 * Archivos estáticos de publico/ (fotos del negocio y fuentes) para el servidor de Node. En
 * Cloudflare los sirve la plataforma antes de llegar al Worker (assets en wrangler.jsonc).
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { texto } from "./http.js";

const TIPOS: Record<string, string> = {
  webp: "image/webp",
  avif: "image/avif",
  jpg: "image/jpeg",
  png: "image/png",
  woff2: "font/woff2",
};
// Una sola carpeta y nombres sin puntos: no hay forma de escribir "..".
const RUTA = /^\/(medios|fuentes)\/([a-z0-9-]+)\.(webp|avif|jpg|png|woff2)$/;

/** null = la ruta no es un archivo de publico/ y debe atenderla la aplicación. */
export async function servirMedio(carpeta: string, ruta: string): Promise<Response | null> {
  const m = RUTA.exec(ruta);
  if (!m) return null;
  const [, grupo, nombre, extension] = m as unknown as [string, string, string, string];
  let bytes: Buffer;
  try {
    bytes = await readFile(join(carpeta, grupo, `${nombre}.${extension}`));
  } catch {
    return null;
  }
  return texto(new Uint8Array(bytes), TIPOS[extension] as string, 200, {
    "cache-control": "public, max-age=86400",
  });
}
