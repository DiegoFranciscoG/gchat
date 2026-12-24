/** Ayudas HTTP sobre la API Fetch estándar (sirven igual en Node y en Workers). */

export class CuerpoDemasiadoGrande extends Error {}

export async function leerCuerpo(req: Request, limite: number): Promise<string> {
  const declarado = Number(req.headers.get("content-length") ?? "0");
  if (declarado > limite) throw new CuerpoDemasiadoGrande();
  return leerFlujo(req.body, limite);
}

/** Lee un flujo como texto UTF-8 y corta apenas pasa el límite (no confía en Content-Length). */
export async function leerFlujo(
  flujo: ReadableStream<Uint8Array> | null,
  limite: number,
): Promise<string> {
  if (!flujo) return "";
  const lector = flujo.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > limite) {
      await lector.cancel();
      throw new CuerpoDemasiadoGrande();
    }
    partes.push(value);
  }
  const unido = new Uint8Array(total);
  let pos = 0;
  for (const p of partes) {
    unido.set(p, pos);
    pos += p.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(unido);
}

const SEGURIDAD: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "DENY",
};

export const CSP_HTML =
  "default-src 'none'; img-src 'self' https: data:; style-src 'self'; font-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

export function json(datos: unknown, estado = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(datos), {
    status: estado,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...SEGURIDAD,
      ...extra,
    },
  });
}

export function texto(
  cuerpo: string | Uint8Array<ArrayBuffer>,
  tipo: string,
  estado = 200,
  extra: Record<string, string> = {},
): Response {
  return new Response(cuerpo, {
    status: estado,
    headers: { "content-type": tipo, ...SEGURIDAD, ...extra },
  });
}

export function html(cuerpo: string, estado = 200): Response {
  return texto(cuerpo, "text/html; charset=utf-8", estado, {
    "content-security-policy": CSP_HTML,
    "cache-control": "public, max-age=300",
  });
}

/** Compara secretos en tiempo constante (sobre su SHA-256, así el largo tampoco se filtra). */
export async function igualesSeguro(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  const va = new Uint8Array(x);
  const vb = new Uint8Array(y);
  let dif = 0;
  for (let i = 0; i < va.length; i++) dif |= (va[i] as number) ^ (vb[i] as number);
  return dif === 0;
}

/** Lee profile="…" de la cabecera UCP-Agent (diccionario RFC 8941). */
export function perfilAgente(cabecera: string | null): string | null {
  if (!cabecera) return null;
  const m = /(?:^|[,;\s])profile\s*=\s*"([^"]{1,500})"/.exec(cabecera);
  return m?.[1] ?? null;
}
