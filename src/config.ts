export const VERSION = "0.1.0";

export interface Config {
  /** URL pública sin barra final, por ejemplo https://tienda.example.com */
  urlBase: string;
  /** Token de administración; null apaga /admin. */
  tokenAdmin: string | null;
  /** Orígenes de navegador aceptados en /mcp (protección contra DNS rebinding). */
  origenesMcp: string[];
  /** Hoja publicada como CSV que alimenta el catálogo; null = el catálogo se carga a mano. */
  hojaCsv: string | null;
}

export function leerConfig(env: Record<string, string | undefined>): Config {
  const urlBase = (env.GCHAT_URL_BASE ?? "http://localhost:8787").replace(/\/+$/, "");
  const url = new URL(urlBase);
  if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
    throw new Error("GCHAT_URL_BASE debe usar https (salvo localhost)");
  }
  const token = env.GCHAT_TOKEN_ADMIN?.trim() || null;
  if (token !== null && token.length < 32) {
    throw new Error("GCHAT_TOKEN_ADMIN debe tener al menos 32 caracteres");
  }
  return {
    urlBase,
    tokenAdmin: token,
    origenesMcp: (env.GCHAT_ORIGENES_MCP ?? "")
      .split(",")
      .map((o) => o.trim())
      .filter(Boolean),
    hojaCsv: env.GCHAT_HOJA_CSV?.trim() || null,
  };
}
