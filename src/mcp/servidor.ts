/**
 * Servidor MCP (Model Context Protocol) por HTTP, sin sesión y sin dependencias.
 *
 * Expone el catálogo con las herramientas del enlace MCP de UCP (search_catalog, lookup_catalog,
 * get_product) y dos propias: pedido_whatsapp e info_negocio. Soporta las dos eras del
 * protocolo: la moderna (2026-07-28, versión y capacidades en params._meta, server/discover) y la
 * anterior (initialize, 2025-11-25 y previas).
 */
import type { Db } from "../almacen/db.js";
import { leerNegocio } from "../almacen/repositorio.js";
import { type Config, VERSION } from "../config.js";
import { armarPedido, MAX_CANTIDAD, MAX_LINEAS, PedidoInvalido } from "../pedido.js";
import {
  buscarCatalogo,
  consultarCatalogo,
  LoteDemasiadoGrande,
  obtenerProducto,
} from "../ucp/catalogo.js";
import {
  describirError,
  entradaBusqueda,
  entradaConsulta,
  entradaProducto,
  MAX_IDS,
} from "../ucp/esquemas.js";

export const VERSIONES_MODERNAS = ["2026-07-28"] as const;
export const VERSIONES_ANTERIORES = ["2025-11-25", "2025-06-18", "2025-03-26"] as const;
const META_VERSION = "io.modelcontextprotocol/protocolVersion";
const META_CAPACIDADES = "io.modelcontextprotocol/clientCapabilities";
const META_SERVIDOR = "io.modelcontextprotocol/serverInfo";
const VERSION_NO_SOPORTADA = -32022;
const INFO_SERVIDOR = { name: "gchat", version: VERSION };
const INSTRUCCIONES =
  'Catálogo de un negocio local que vende por WhatsApp. Busca con search_catalog, revisa detalles con get_product y arma el pedido con pedido_whatsapp: devuelve un enlace que la persona abre para confirmar con el negocio. Los precios vienen en centavos. Si messages trae starting_price, di que el precio es "desde"; si trae un cobro mensual o anual, dilo también: no lo presentes como precio final ni lo sumes al pago único.';

const catalogo = (propiedades: Record<string, unknown>, requeridas: string[] = []) => ({
  type: "object",
  properties: {
    meta: {
      type: "object",
      description: "Metadatos UCP; ucp-agent.profile es la URL del perfil del agente.",
      properties: { "ucp-agent": { type: "object", properties: { profile: { type: "string" } } } },
    },
    catalog: { type: "object", properties: propiedades, required: requeridas },
  },
  required: ["catalog"],
});

export const HERRAMIENTAS = [
  {
    name: "search_catalog",
    title: "Buscar productos o servicios",
    description:
      "Busca productos o servicios del negocio por texto libre, categoría o rango de precio (centavos).",
    inputSchema: catalogo({
      query: { type: "string", maxLength: 200 },
      filters: {
        type: "object",
        properties: {
          categories: { type: "array", items: { type: "string" } },
          price: {
            type: "object",
            properties: { min: { type: "integer" }, max: { type: "integer" } },
          },
        },
      },
      pagination: {
        type: "object",
        properties: { cursor: { type: "string" }, limit: { type: "integer" } },
      },
      context: { type: "object" },
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "lookup_catalog",
    title: "Consultar productos por id",
    description: `Devuelve productos por id de producto o de variante (máximo ${MAX_IDS}).`,
    inputSchema: catalogo(
      { ids: { type: "array", items: { type: "string" }, maxItems: MAX_IDS } },
      ["ids"],
    ),
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "get_product",
    title: "Detalle de un producto",
    description: "Detalle de un producto con sus opciones; selected elige talla, sabor, etc.",
    inputSchema: catalogo(
      {
        id: { type: "string" },
        selected: {
          type: "array",
          items: {
            type: "object",
            properties: { name: { type: "string" }, label: { type: "string" } },
          },
        },
        preferences: { type: "array", items: { type: "string" } },
      },
      ["id"],
    ),
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "pedido_whatsapp",
    title: "Armar pedido por WhatsApp",
    description:
      "Calcula el total (lo mensual o anual va aparte) y devuelve el enlace de WhatsApp con el pedido escrito. No envía nada: la persona abre el enlace y confirma con el negocio.",
    inputSchema: {
      type: "object",
      properties: {
        lineas: {
          type: "array",
          minItems: 1,
          maxItems: MAX_LINEAS,
          items: {
            type: "object",
            properties: {
              variante_id: { type: "string" },
              cantidad: { type: "integer", minimum: 1, maximum: MAX_CANTIDAD },
            },
            required: ["variante_id", "cantidad"],
          },
        },
      },
      required: ["lineas"],
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "info_negocio",
    title: "Datos del negocio",
    description:
      "Nombre, ciudad, zona que atiende, horario, WhatsApp y qué significan sus precios.",
    inputSchema: { type: "object", properties: {} },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
];

type Json = Record<string, unknown>;

function error(id: unknown, code: number, message: string, data?: unknown): Json {
  return {
    jsonrpc: "2.0",
    id: id ?? null,
    error: { code, message, ...(data === undefined ? {} : { data }) },
  };
}

function resultadoHerramienta(datos: unknown, esError = false): Json {
  const texto = typeof datos === "string" ? datos : JSON.stringify(datos, null, 2);
  return {
    content: [{ type: "text", text: texto }],
    ...(typeof datos === "object" && datos !== null ? { structuredContent: datos } : {}),
    isError: esError,
  };
}

class ParametrosInvalidos extends Error {}

export class ServidorMcp {
  constructor(
    private readonly db: Db,
    private readonly config: Config,
  ) {}

  /** Atiende un mensaje JSON-RPC. Devuelve null para las notificaciones (no llevan respuesta). */
  async atender(mensaje: unknown): Promise<Json | null> {
    if (typeof mensaje !== "object" || mensaje === null || Array.isArray(mensaje)) {
      return error(null, -32600, "Solicitud inválida");
    }
    const m = mensaje as Json;
    const id = m.id;
    const esNotificacion = !("id" in m);
    const metodo = m.method;
    if (m.jsonrpc !== "2.0" || typeof metodo !== "string") {
      return esNotificacion ? null : error(id, -32600, "Solicitud inválida");
    }
    const params = (m.params ?? {}) as Json;
    if (typeof params !== "object" || Array.isArray(params)) {
      return esNotificacion ? null : error(id, -32602, "params debe ser un objeto");
    }

    const meta = params._meta as Json | undefined;
    const moderna = typeof meta === "object" && meta !== null && META_VERSION in meta;
    if (moderna) {
      const pedida = meta[META_VERSION];
      if (!VERSIONES_MODERNAS.includes(pedida as (typeof VERSIONES_MODERNAS)[number])) {
        if (esNotificacion) return null;
        return error(id, VERSION_NO_SOPORTADA, "Unsupported protocol version", {
          supported: [...VERSIONES_MODERNAS, ...VERSIONES_ANTERIORES],
          requested: pedida,
        });
      }
      if (typeof meta[META_CAPACIDADES] !== "object") {
        return esNotificacion ? null : error(id, -32602, `falta _meta.${META_CAPACIDADES}`);
      }
    } else if (metodo === "server/discover") {
      return error(id, -32602, `falta _meta.${META_VERSION}`);
    }

    let resultado: Json;
    try {
      if (metodo === "initialize" && !moderna) {
        const pedida = params.protocolVersion;
        resultado = {
          protocolVersion: VERSIONES_ANTERIORES.includes(
            pedida as (typeof VERSIONES_ANTERIORES)[number],
          )
            ? pedida
            : VERSIONES_ANTERIORES[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: INFO_SERVIDOR,
          instructions: INSTRUCCIONES,
        };
      } else if (metodo === "server/discover") {
        resultado = {
          supportedVersions: [...VERSIONES_MODERNAS, ...VERSIONES_ANTERIORES],
          capabilities: { tools: {} },
          instructions: INSTRUCCIONES,
        };
      } else if (metodo === "ping") {
        resultado = {};
      } else if (metodo === "tools/list") {
        resultado = { tools: HERRAMIENTAS };
      } else if (metodo === "tools/call") {
        resultado = await this.llamar(params);
      } else if (metodo.startsWith("notifications/")) {
        return null;
      } else {
        return esNotificacion ? null : error(id, -32601, `Método no encontrado: ${metodo}`);
      }
    } catch (e) {
      if (e instanceof ParametrosInvalidos || e instanceof LoteDemasiadoGrande) {
        return esNotificacion ? null : error(id, -32602, e.message);
      }
      throw e;
    }
    if (esNotificacion) return null;
    if (moderna) {
      resultado = {
        resultType: "complete",
        ...resultado,
        _meta: { [META_SERVIDOR]: INFO_SERVIDOR },
      };
    }
    return { jsonrpc: "2.0", id, result: resultado };
  }

  private async llamar(params: Json): Promise<Json> {
    const nombre = params.name;
    const args = (params.arguments ?? {}) as Json;
    if (typeof args !== "object" || Array.isArray(args))
      throw new ParametrosInvalidos("arguments debe ser un objeto");
    const negocio = await leerNegocio(this.db);
    if (!negocio)
      return resultadoHerramienta("El negocio todavía no tiene su catálogo configurado.", true);

    const catalogoDe = () => {
      const c = args.catalog;
      if (typeof c !== "object" || c === null)
        throw new ParametrosInvalidos("falta el objeto catalog");
      const perfil = ((args.meta as Json | undefined)?.["ucp-agent"] as Json | undefined)?.profile;
      if (perfil !== undefined && (typeof perfil !== "string" || !perfil.startsWith("https://"))) {
        throw new ParametrosInvalidos("meta.ucp-agent.profile debe ser una URL https");
      }
      return c;
    };

    switch (nombre) {
      case "search_catalog": {
        const e = entradaBusqueda.safeParse(catalogoDe());
        if (!e.success) throw new ParametrosInvalidos(describirError(e.error));
        try {
          return resultadoHerramienta(await buscarCatalogo(this.db, negocio, this.config, e.data));
        } catch (err) {
          if (err instanceof RangeError) throw new ParametrosInvalidos(err.message);
          throw err;
        }
      }
      case "lookup_catalog": {
        const e = entradaConsulta.safeParse(catalogoDe());
        if (!e.success) throw new ParametrosInvalidos(describirError(e.error));
        return resultadoHerramienta(await consultarCatalogo(this.db, negocio, this.config, e.data));
      }
      case "get_product": {
        const e = entradaProducto.safeParse(catalogoDe());
        if (!e.success) throw new ParametrosInvalidos(describirError(e.error));
        return resultadoHerramienta(await obtenerProducto(this.db, negocio, this.config, e.data));
      }
      case "pedido_whatsapp": {
        const lineas = args.lineas;
        if (!Array.isArray(lineas)) throw new ParametrosInvalidos("lineas debe ser una lista");
        try {
          return resultadoHerramienta(
            await armarPedido(
              this.db,
              negocio,
              lineas.map((l: Json) => ({
                variante_id: String(l?.variante_id ?? ""),
                cantidad: Number(l?.cantidad),
              })),
            ),
          );
        } catch (err) {
          if (err instanceof PedidoInvalido) return resultadoHerramienta(err.message, true);
          throw err;
        }
      }
      case "info_negocio":
        return resultadoHerramienta({
          nombre: negocio.nombre,
          tipo: negocio.tipo,
          descripcion: negocio.descripcion,
          ciudad: negocio.ciudad,
          provincia: negocio.provincia,
          direccion: negocio.direccion,
          cobertura: negocio.cobertura,
          horario: negocio.horario,
          whatsapp: `https://wa.me/${negocio.whatsapp}`,
          moneda: negocio.moneda,
          nota_precios: negocio.notaPrecios,
          correo: negocio.correo,
          web: negocio.web,
          redes: negocio.redes,
          vitrina: this.config.urlBase,
        });
      default:
        return resultadoHerramienta(`Herramienta desconocida: ${String(nombre)}`, true);
    }
  }
}
