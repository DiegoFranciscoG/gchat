/** Arma el mensaje de pedido para WhatsApp a partir de ids de variantes. No guarda nada. */
import type { Db } from "./almacen/db.js";
import { variantesPorId } from "./almacen/repositorio.js";
import type { Negocio } from "./dominio/tipos.js";
import { enlaceWhatsapp, type LineaPedido, mensajePedido } from "./whatsapp/enlace.js";

export const MAX_LINEAS = 20;
export const MAX_CANTIDAD = 99;

export interface LineaEntrada {
  variante_id: string;
  cantidad: number;
}

export class PedidoInvalido extends Error {}

export async function armarPedido(db: Db, negocio: Negocio, lineas: LineaEntrada[]) {
  if (lineas.length === 0 || lineas.length > MAX_LINEAS) {
    throw new PedidoInvalido(`el pedido debe tener entre 1 y ${MAX_LINEAS} líneas`);
  }
  for (const l of lineas) {
    if (!Number.isInteger(l.cantidad) || l.cantidad < 1 || l.cantidad > MAX_CANTIDAD) {
      throw new PedidoInvalido(`cantidad inválida para ${l.variante_id}: de 1 a ${MAX_CANTIDAD}`);
    }
  }
  const encontradas = await variantesPorId(
    db,
    lineas.map((l) => l.variante_id),
  );
  const faltantes = lineas.filter((l) => !encontradas.has(l.variante_id)).map((l) => l.variante_id);
  const agotadas: string[] = [];
  const lineasPedido: LineaPedido[] = [];
  for (const l of lineas) {
    const e = encontradas.get(l.variante_id);
    if (!e) continue;
    if (!e.variante.disponible) {
      agotadas.push(l.variante_id);
      continue;
    }
    const titulo = e.variante.opciones.length ? `${e.producto} (${e.variante.titulo})` : e.producto;
    lineasPedido.push({ titulo, cantidad: l.cantidad, precioCentavos: e.variante.precioCentavos });
  }
  if (faltantes.length === lineas.length)
    throw new PedidoInvalido("no existe ninguna de esas variantes; usa los id de variants");
  if (lineasPedido.length === 0)
    throw new PedidoInvalido("ningún producto del pedido está disponible");
  const total = lineasPedido.reduce((s, l) => s + l.cantidad * l.precioCentavos, 0);
  return {
    whatsapp_url: enlaceWhatsapp(
      negocio.whatsapp,
      mensajePedido(negocio.nombre, lineasPedido, negocio.moneda),
    ),
    total: { amount: total, currency: negocio.moneda },
    lineas: lineasPedido.map((l) => ({
      titulo: l.titulo,
      cantidad: l.cantidad,
      subtotal: { amount: l.cantidad * l.precioCentavos, currency: negocio.moneda },
    })),
    no_encontradas: faltantes,
    agotadas,
    nota: "El pedido se confirma y se paga por WhatsApp con el negocio; GChat no cobra ni guarda datos.",
  };
}
