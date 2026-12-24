/**
 * Aplicación HTTP de GChat sobre la API Fetch: (Request) => Promise<Response>. La usan igual el
 * servidor de Node (src/node.ts) y el Worker de Cloudflare (src/worker.ts).
 */
import type { Db } from "./almacen/db.js";
import {
  buscar,
  leerNegocio,
  migrar,
  porHandle,
  ultimaImportacion,
} from "./almacen/repositorio.js";
import type { Config } from "./config.js";
import { NegocioInvalido } from "./dominio/negocio.js";
import {
  CuerpoDemasiadoGrande,
  html,
  igualesSeguro,
  json,
  leerCuerpo,
  perfilAgente,
  texto,
} from "./http.js";
import { CsvInvalido } from "./importar/csv.js";
import { ServidorMcp } from "./mcp/servidor.js";
import {
  configurarNegocio,
  ImportacionRechazada,
  importarCsv,
  MAX_BYTES_CSV,
  sincronizarDesdeUrl,
} from "./servicio.js";
import {
  buscarCatalogo,
  consultarCatalogo,
  LoteDemasiadoGrande,
  obtenerProducto,
  UCP_VERSION,
} from "./ucp/catalogo.js";
import {
  describirError,
  entradaBusqueda,
  entradaConsulta,
  entradaProducto,
} from "./ucp/esquemas.js";
import { perfilUcp } from "./ucp/perfil.js";
import { FUENTE_WOFF2_BASE64 } from "./web/fuente.js";
import { ESTILOS_SERVICIOS, fichaServicio, inicioServicios } from "./web/servicios.js";
import {
  ESTILOS,
  llmsTxt,
  paginaInicio,
  paginaNoEncontrada,
  paginaProducto,
  RUTA_FUENTE,
  sitemap,
} from "./web/vitrina.js";

let fuente: Uint8Array<ArrayBuffer> | null = null;
function bytesFuente(): Uint8Array<ArrayBuffer> {
  fuente ??= Uint8Array.from(atob(FUENTE_WOFF2_BASE64), (c) => c.charCodeAt(0));
  return fuente;
}

const MAX_BYTES_JSON = 64 * 1024;

function errorUcp(
  estado: number,
  code: string,
  content: string,
  extra: Record<string, string> = {},
): Response {
  return json(
    {
      ucp: { version: UCP_VERSION, status: "error" },
      messages: [{ type: "error", code, content, severity: "unrecoverable" }],
    },
    estado,
    extra,
  );
}

export function crearApp(
  db: Db,
  config: Config,
  fetchFn: typeof fetch = fetch,
): (req: Request) => Promise<Response> {
  let lista: Promise<void> | null = null;
  const mcp = new ServidorMcp(db, config);

  const preparar = () => {
    lista ??= migrar(db).catch((e) => {
      lista = null;
      throw e;
    });
    return lista;
  };

  async function autorizado(req: Request): Promise<boolean> {
    if (!config.tokenAdmin) return false;
    const m = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "");
    return m ? igualesSeguro(m[1] as string, config.tokenAdmin) : false;
  }

  async function ucpRest(req: Request, ruta: string): Promise<Response> {
    const requestId = req.headers.get("request-id") ?? crypto.randomUUID();
    const eco = { "request-id": requestId.slice(0, 128) };
    const perfil = perfilAgente(req.headers.get("ucp-agent"));
    if (!perfil?.startsWith("https://")) {
      return errorUcp(
        400,
        "invalid_ucp_agent",
        'Falta la cabecera UCP-Agent con profile="https://…".',
        eco,
      );
    }
    const negocio = await leerNegocio(db);
    if (!negocio)
      return errorUcp(503, "not_configured", "El catálogo todavía no está configurado.", eco);
    let cuerpo: unknown;
    try {
      cuerpo = JSON.parse((await leerCuerpo(req, MAX_BYTES_JSON)) || "{}");
    } catch (e) {
      if (e instanceof CuerpoDemasiadoGrande)
        return errorUcp(413, "payload_too_large", "Cuerpo de más de 64 KB.", eco);
      return errorUcp(400, "invalid_json", "El cuerpo no es JSON válido.", eco);
    }
    const entrada = (cuerpo as { catalog?: unknown })?.catalog ?? cuerpo;
    try {
      if (ruta === "/ucp/catalog/search") {
        const e = entradaBusqueda.safeParse(entrada);
        if (!e.success) return errorUcp(400, "invalid_request", describirError(e.error), eco);
        return json(await buscarCatalogo(db, negocio, config, e.data), 200, eco);
      }
      if (ruta === "/ucp/catalog/lookup") {
        const e = entradaConsulta.safeParse(entrada);
        if (!e.success) return errorUcp(400, "invalid_request", describirError(e.error), eco);
        return json(await consultarCatalogo(db, negocio, config, e.data), 200, eco);
      }
      const e = entradaProducto.safeParse(entrada);
      if (!e.success) return errorUcp(400, "invalid_request", describirError(e.error), eco);
      const r = await obtenerProducto(db, negocio, config, e.data);
      return json(r, "product" in r ? 200 : 404, eco);
    } catch (err) {
      if (err instanceof LoteDemasiadoGrande || err instanceof RangeError) {
        return errorUcp(400, "invalid_request", err.message, eco);
      }
      throw err;
    }
  }

  async function rutaMcp(req: Request): Promise<Response> {
    if (req.method !== "POST") return json({ error: "usa POST" }, 405, { allow: "POST" });
    const origen = req.headers.get("origin");
    if (origen && !config.origenesMcp.includes(origen))
      return json({ error: "origen no permitido" }, 403);
    let mensaje: unknown;
    try {
      mensaje = JSON.parse(await leerCuerpo(req, MAX_BYTES_JSON));
    } catch (e) {
      if (e instanceof CuerpoDemasiadoGrande)
        return json(
          { jsonrpc: "2.0", id: null, error: { code: -32600, message: "mensaje muy grande" } },
          413,
        );
      return json(
        { jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON inválido" } },
        400,
      );
    }
    if (Array.isArray(mensaje)) {
      return json(
        { jsonrpc: "2.0", id: null, error: { code: -32600, message: "no se aceptan lotes" } },
        400,
      );
    }
    const respuesta = await mcp.atender(mensaje);
    return respuesta ? json(respuesta) : new Response(null, { status: 202 });
  }

  async function admin(req: Request, ruta: string): Promise<Response> {
    if (!config.tokenAdmin) return texto("No encontrado", "text/plain; charset=utf-8", 404);
    if (!(await autorizado(req)))
      return json({ error: "no autorizado" }, 401, { "www-authenticate": "Bearer" });
    try {
      if (ruta === "/admin/negocio" && req.method === "PUT") {
        await configurarNegocio(db, JSON.parse(await leerCuerpo(req, MAX_BYTES_JSON)));
        return json({ estado: "guardado", negocio: await leerNegocio(db) });
      }
      if (ruta === "/admin/catalogo" && req.method === "PUT") {
        const r = await importarCsv(db, await leerCuerpo(req, MAX_BYTES_CSV), "admin");
        return json({ estado: "importado", ...r });
      }
      if (ruta === "/admin/sincronizar" && req.method === "POST") {
        if (!config.hojaCsv) return json({ error: "falta GCHAT_HOJA_CSV" }, 409);
        const r = await sincronizarDesdeUrl(db, config.hojaCsv, fetchFn);
        return json(r === "sin-cambios" ? { estado: r } : { estado: "importado", ...r });
      }
      if (ruta === "/admin/estado" && req.method === "GET") {
        return json({
          negocio: await leerNegocio(db),
          ultima_importacion: await ultimaImportacion(db),
          hoja_configurada: config.hojaCsv !== null,
        });
      }
    } catch (e) {
      if (e instanceof CuerpoDemasiadoGrande)
        return json({ error: "cuerpo demasiado grande" }, 413);
      if (e instanceof SyntaxError) return json({ error: "JSON inválido" }, 400);
      if (e instanceof NegocioInvalido || e instanceof CsvInvalido)
        return json({ error: e.message }, 400);
      if (e instanceof ImportacionRechazada)
        return json({ error: e.message, errores: e.errores }, 422);
      throw e;
    }
    return json({ error: "método no permitido" }, 405);
  }

  async function web(ruta: string, url: URL): Promise<Response> {
    const negocio = await leerNegocio(db);
    const actualizado = (await ultimaImportacion(db))?.en ?? null;
    if (ruta === "/llms.txt") {
      const r = await buscar(db, { desde: 0, limite: 200 });
      return texto(
        llmsTxt(negocio, r.productos, config, actualizado),
        "text/markdown; charset=utf-8",
      );
    }
    if (ruta === "/sitemap.xml") {
      const r = await buscar(db, { desde: 0, limite: 5000 });
      return texto(sitemap(r.productos, config), "application/xml; charset=utf-8");
    }
    if (!negocio)
      return html(
        paginaNoEncontrada().replace("No encontramos esa página", "Catálogo en preparación"),
        503,
      );
    if (ruta === "/") {
      const q = (url.searchParams.get("q") ?? "").slice(0, 200).trim();
      const r = await buscar(db, { ...(q ? { consulta: q } : {}), desde: 0, limite: 500 });
      const inicio = negocio.tipo === "servicios" ? inicioServicios : paginaInicio;
      return html(inicio(negocio, r.productos, config, q, r.total, actualizado));
    }
    const m = /^\/p\/([a-z0-9-]{1,80})$/.exec(ruta);
    const producto = m ? await porHandle(db, m[1] as string) : null;
    if (!producto) return html(paginaNoEncontrada(), 404);
    const relacionados = producto.categoria
      ? (await buscar(db, { categorias: [producto.categoria], desde: 0, limite: 5 })).productos
      : [];
    const ficha = negocio.tipo === "servicios" ? fichaServicio : paginaProducto;
    return html(ficha(negocio, producto, config, relacionados, actualizado));
  }

  return async (req: Request): Promise<Response> => {
    const url = new URL(req.url);
    const ruta = url.pathname;
    try {
      await preparar();
      if (ruta === "/salud") return json({ estado: "ok" });
      if (ruta === "/estilos.css")
        return texto(ESTILOS, "text/css; charset=utf-8", 200, {
          "cache-control": "public, max-age=86400",
        });
      if (ruta === "/servicios.css")
        return texto(ESTILOS_SERVICIOS, "text/css; charset=utf-8", 200, {
          "cache-control": "public, max-age=86400",
        });
      if (ruta === RUTA_FUENTE)
        return texto(bytesFuente(), "font/woff2", 200, {
          "cache-control": "public, max-age=31536000, immutable",
        });
      if (ruta === "/robots.txt") {
        return texto(
          `User-agent: *\nAllow: /\nDisallow: /admin/\nSitemap: ${config.urlBase}/sitemap.xml\n`,
          "text/plain; charset=utf-8",
        );
      }
      if (ruta === "/.well-known/ucp")
        return json(perfilUcp(config), 200, { "cache-control": "public, max-age=300" });
      if (ruta === "/mcp") return await rutaMcp(req);
      if (ruta.startsWith("/ucp/catalog/")) {
        if (
          !["/ucp/catalog/search", "/ucp/catalog/lookup", "/ucp/catalog/product"].includes(ruta)
        ) {
          return errorUcp(404, "not_found", "Ruta UCP desconocida.");
        }
        if (req.method !== "POST") return json({ error: "usa POST" }, 405, { allow: "POST" });
        return await ucpRest(req, ruta);
      }
      if (ruta.startsWith("/admin/")) return await admin(req, ruta);
      if (req.method !== "GET" && req.method !== "HEAD")
        return json({ error: "método no permitido" }, 405, { allow: "GET, HEAD" });
      return await web(ruta, url);
    } catch (e) {
      console.error("error interno", e instanceof Error ? e.message : e);
      return json({ error: "error interno" }, 500);
    }
  };
}
