/**
 * Capacidades de catálogo de UCP (Universal Commerce Protocol, versión 2026-08-25):
 * dev.ucp.shopping.catalog.search y dev.ucp.shopping.catalog.lookup. La misma lógica sirve a la
 * API REST y a las herramientas MCP; solo cambia el transporte.
 *
 * Precios en unidades menores (centavos), como pide la especificación. El pedido no se paga
 * aquí: cada producto trae el enlace para pedirlo por WhatsApp.
 */

import type { Db } from "../almacen/db.js";
import { buscar, porIds } from "../almacen/repositorio.js";
import type { Config } from "../config.js";
import { textoPrecio } from "../dominio/precio.js";
import type { Negocio, Periodo, Producto, Variante } from "../dominio/tipos.js";
import { enlaceWhatsapp, mensajePedido } from "../whatsapp/enlace.js";
import {
  type EntradaBusqueda,
  type EntradaConsulta,
  type EntradaProducto,
  LIMITE_MAXIMO,
  LIMITE_POR_DEFECTO,
  MAX_IDS,
} from "./esquemas.js";

export const UCP_VERSION = "2026-08-25";
export const CAP_BUSQUEDA = "dev.ucp.shopping.catalog.search";
export const CAP_CONSULTA = "dev.ucp.shopping.catalog.lookup";
export const EXTENSION = "io.github.diegofranciscog.gchat";

export interface Mensaje {
  type: "error" | "warning" | "info";
  code: string;
  content: string;
  severity?: "recoverable" | "unrecoverable";
  /** "disclosure": quien muestre el producto debe enseñar este aviso junto al precio (UCP). */
  presentation?: "disclosure";
  /** JSONPath (RFC 9535) de lo que explica el aviso. */
  path?: string;
}

export class LoteDemasiadoGrande extends Error {}

function sobre(capacidad: string, estado?: "error") {
  return {
    version: UCP_VERSION,
    ...(estado ? { status: estado } : {}),
    capabilities: { [capacidad]: [{ version: UCP_VERSION }] },
  };
}

export function precioUcp(centavos: number, moneda: string) {
  return { amount: centavos, currency: moneda };
}

const PERIODO_UCP: Record<Periodo, string> = { mes: "month", ano: "year" };

/**
 * UCP 2026-08-25 no tiene campos para "desde" ni para cobros mensuales. Sin aviso, un agente leería
 * 24000 como precio final, así que va de dos formas: un mensaje "disclosure" que apunta al
 * producto (parte del estándar) y los datos en la extensión propia de cada variante.
 */
function avisosDePrecio(productos: Producto[], negocio: Negocio, raiz: string): Mensaje[] {
  return productos.flatMap((p, i): Mensaje[] => {
    const desde = p.variantes.some((v) => v.desde);
    const periodica = p.variantes.find((v) => v.periodo);
    if (!desde && !periodica) return [];
    const path = `${raiz.replace("#", String(i))}.price_range`;
    const barata = p.variantes.reduce((a, b) => (b.precioCentavos < a.precioCentavos ? b : a));
    const cuanto = textoPrecio(barata, negocio.moneda, negocio.tipo === "servicios");
    return [
      {
        type: "warning",
        code: desde ? "starting_price" : "recurring_price",
        presentation: "disclosure",
        path,
        content: `${p.titulo}: ${cuanto}.${desde ? " Es un precio de partida; el valor final lo confirma el negocio." : ""}`,
      },
    ];
  });
}

function opcionesDe(p: Producto) {
  const nombres: string[] = [];
  const valores = new Map<string, string[]>();
  for (const v of p.variantes) {
    for (const [n, x] of v.opciones) {
      if (!valores.has(n)) {
        nombres.push(n);
        valores.set(n, []);
      }
      const lista = valores.get(n) as string[];
      if (!lista.includes(x)) lista.push(x);
    }
  }
  return nombres.map((n) => ({
    name: n,
    values: (valores.get(n) as string[]).map((label) => ({ label })),
  }));
}

export function aProductoUcp(p: Producto, negocio: Negocio, config: Config) {
  const precios = p.variantes.map((v) => v.precioCentavos);
  const moneda = negocio.moneda;
  const variante = (v: Variante) => ({
    id: v.id,
    ...(v.sku ? { sku: v.sku } : {}),
    title: v.titulo,
    description: { plain: p.descripcion },
    price: precioUcp(v.precioCentavos, moneda),
    availability: { available: v.disponible },
    options: v.opciones.map(([name, label]) => ({ name, label })),
    tags: [] as string[],
    seller: { name: negocio.nombre },
    metadata: {
      [EXTENSION]: {
        whatsapp_order_url: enlaceWhatsapp(
          negocio.whatsapp,
          mensajePedido(negocio, [{ ...v, titulo: tituloLinea(p, v), cantidad: 1 }]),
        ),
        price_text: textoPrecio(v, moneda, negocio.tipo === "servicios"),
        price_type: v.desde ? "starting_from" : "fixed",
        ...(v.periodo ? { billing_period: PERIODO_UCP[v.periodo] } : {}),
      },
    },
  });
  return {
    id: p.id,
    handle: p.handle,
    title: p.titulo,
    description: { plain: p.descripcion },
    url: `${config.urlBase}/p/${encodeURIComponent(p.handle)}`,
    categories: p.categoria ? [{ value: p.categoria, taxonomy: "merchant" }] : [],
    price_range: {
      min: precioUcp(Math.min(...precios), moneda),
      max: precioUcp(Math.max(...precios), moneda),
    },
    media: p.imagenUrl ? [{ type: "image", url: p.imagenUrl, alt_text: p.titulo }] : [],
    options: opcionesDe(p),
    variants: p.variantes.map(variante),
    metadata: {
      [EXTENSION]: {
        whatsapp: `https://wa.me/${negocio.whatsapp}`,
        order_channel: "whatsapp",
        ...(negocio.ciudad ? { city: negocio.ciudad } : {}),
        ...(negocio.cobertura ? { service_area: negocio.cobertura } : {}),
      },
    },
  };
}

export function tituloLinea(p: Producto, v: Variante): string {
  return v.opciones.length ? `${p.titulo} (${v.titulo})` : p.titulo;
}

function cursor(desde: number): string {
  return btoa(`o:${desde}`).replace(/=+$/, "");
}

export function leerCursor(c: string | undefined): number {
  if (!c) return 0;
  try {
    const m = /^o:(\d{1,7})$/.exec(atob(c));
    if (m) return Number(m[1]);
  } catch {
    // cae al error de abajo
  }
  throw new RangeError("cursor inválido");
}

function avisoMoneda(
  entrada: { context?: { currency?: string | undefined } | undefined },
  negocio: Negocio,
): Mensaje[] {
  const pedida = entrada.context?.currency?.toUpperCase();
  return pedida && pedida !== negocio.moneda
    ? [
        {
          type: "warning",
          code: "currency_unavailable",
          content: `Precios solo en ${negocio.moneda}.`,
        },
      ]
    : [];
}

export async function buscarCatalogo(db: Db, negocio: Negocio, config: Config, e: EntradaBusqueda) {
  const desde = leerCursor(e.pagination?.cursor);
  const limite = Math.min(e.pagination?.limit ?? LIMITE_POR_DEFECTO, LIMITE_MAXIMO);
  const r = await buscar(db, {
    ...(e.query ? { consulta: e.query } : {}),
    ...(e.filters?.categories ? { categorias: e.filters.categories } : {}),
    ...(e.filters?.price?.min !== undefined ? { precioMin: e.filters.price.min } : {}),
    ...(e.filters?.price?.max !== undefined ? { precioMax: e.filters.price.max } : {}),
    desde,
    limite,
  });
  const siguiente = desde + r.productos.length;
  const mensajes = [
    ...avisoMoneda(e, negocio),
    ...avisosDePrecio(r.productos, negocio, "$.products[#]"),
  ];
  return {
    ucp: sobre(CAP_BUSQUEDA),
    products: r.productos.map((p) => aProductoUcp(p, negocio, config)),
    pagination: {
      has_next_page: siguiente < r.total,
      total_count: r.total,
      ...(siguiente < r.total ? { cursor: cursor(siguiente) } : {}),
    },
    ...(mensajes.length ? { messages: mensajes } : {}),
  };
}

export async function consultarCatalogo(
  db: Db,
  negocio: Negocio,
  config: Config,
  e: EntradaConsulta,
) {
  if (e.ids.length > MAX_IDS) throw new LoteDemasiadoGrande(`máximo ${MAX_IDS} ids por consulta`);
  const r = await porIds(db, e.ids);
  const mensajes: Mensaje[] = [
    ...r.faltantes.map(
      (id): Mensaje => ({
        type: "info",
        code: "not_found",
        content: `No existe el producto o variante ${id}.`,
      }),
    ),
    ...avisoMoneda(e, negocio),
    ...avisosDePrecio(r.productos, negocio, "$.products[#]"),
  ];
  return {
    ucp: sobre(CAP_CONSULTA),
    products: r.productos.map((p) => aProductoUcp(p, negocio, config)),
    ...(mensajes.length ? { messages: mensajes } : {}),
  };
}

/** Variantes que cumplen la selección; si ninguna, se relajan opciones en el orden de preferences. */
export function elegirVariantes(
  p: Producto,
  seleccion: { name: string; label: string }[],
  preferencias: string[],
) {
  const cumple = (v: Variante, sel: { name: string; label: string }[]) =>
    sel.every((s) =>
      v.opciones.some(
        ([n, x]) =>
          n.toLowerCase() === s.name.toLowerCase() && x.toLowerCase() === s.label.toLowerCase(),
      ),
    );
  let sel = [...seleccion];
  let candidatas = p.variantes.filter((v) => cumple(v, sel));
  // Se suelta primero la opción que el agente marcó como menos importante (la última de preferences).
  const orden = [...preferencias].reverse();
  while (candidatas.length === 0 && sel.length > 0) {
    const soltar = orden.find((n) => sel.some((s) => s.name.toLowerCase() === n.toLowerCase()));
    sel = soltar
      ? sel.filter((s) => s.name.toLowerCase() !== soltar.toLowerCase())
      : sel.slice(0, -1);
    candidatas = p.variantes.filter((v) => cumple(v, sel));
  }
  return { candidatas, seleccionAplicada: sel };
}

export async function obtenerProducto(
  db: Db,
  negocio: Negocio,
  config: Config,
  e: EntradaProducto,
) {
  const r = await porIds(db, [e.id]);
  const p = r.productos[0];
  if (!p) {
    return {
      ucp: sobre(CAP_CONSULTA, "error"),
      messages: [
        {
          type: "error",
          code: "not_found",
          content: `No existe el producto ${e.id}.`,
          severity: "unrecoverable",
        },
      ] satisfies Mensaje[],
    };
  }
  const desdeVariante = p.variantes.find((v) => v.id === e.id);
  const seleccion =
    e.selected ??
    (desdeVariante ? desdeVariante.opciones.map(([name, label]) => ({ name, label })) : []);
  const { candidatas, seleccionAplicada } = elegirVariantes(p, seleccion, e.preferences ?? []);
  const base = aProductoUcp(p, negocio, config);
  const otras = (nombre: string) =>
    seleccionAplicada.filter((s) => s.name.toLowerCase() !== nombre.toLowerCase());
  const options = base.options.map((o) => ({
    name: o.name,
    values: o.values.map(({ label }) => {
      const conValor = p.variantes.filter((v) =>
        [...otras(o.name), { name: o.name, label }].every((s) =>
          v.opciones.some(
            ([n, x]) =>
              n.toLowerCase() === s.name.toLowerCase() && x.toLowerCase() === s.label.toLowerCase(),
          ),
        ),
      );
      return { label, exists: conValor.length > 0, available: conValor.some((v) => v.disponible) };
    }),
  }));
  const ids = new Set(candidatas.map((v) => v.id));
  const mensajes: Mensaje[] = [
    ...avisoMoneda(e, negocio),
    ...avisosDePrecio([{ ...p, variantes: candidatas }], negocio, "$.product"),
  ];
  if (seleccionAplicada.length < seleccion.length) {
    mensajes.push({
      type: "info",
      code: "selection_relaxed",
      content: "No hay una variante exacta; se soltaron opciones.",
    });
  }
  return {
    ucp: sobre(CAP_CONSULTA),
    product: { ...base, options, variants: base.variants.filter((v) => ids.has(v.id)) },
    ...(mensajes.length ? { messages: mensajes } : {}),
  };
}
