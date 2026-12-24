/**
 * Enlaces "click to chat" de WhatsApp (https://wa.me/<número>?text=<mensaje>). El pedido se
 * cierra en el chat del negocio, como ya venden hoy: GChat no cobra ni guarda datos del cliente.
 */
import { formatearCentavos, textoPrecio } from "../dominio/precio.js";
import type { Negocio, Periodo, Precio } from "../dominio/tipos.js";

export class NumeroInvalido extends Error {}

/**
 * Normaliza un número a formato internacional sin "+". Ecuador: celular 09XXXXXXXX y fijo
 * 0[2-7]XXXXXXX pasan a 593…; un número que ya empieza con 593 se valida igual.
 */
export function normalizarWhatsapp(entrada: string): string {
  const digitos = entrada.replace(/[\s()+.-]/g, "");
  if (!/^\d+$/.test(digitos)) throw new NumeroInvalido("el número solo puede tener dígitos");
  let n = digitos;
  if (/^0[2-9]\d{7,8}$/.test(n)) n = `593${n.slice(1)}`;
  if (n.startsWith("593")) {
    if (!/^593(9\d{8}|[2-7]\d{7})$/.test(n)) {
      throw new NumeroInvalido("número de Ecuador inválido (celular 09XXXXXXXX)");
    }
    return n;
  }
  if (n.startsWith("0") || n.length < 8 || n.length > 15) {
    throw new NumeroInvalido("usa el número con código de país, por ejemplo 593991234567");
  }
  return n;
}

export interface LineaPedido extends Precio {
  titulo: string;
  cantidad: number;
}

export interface TotalPedido {
  /** Suma de lo que se paga una sola vez. */
  unico: number;
  /** Lo que se cobra cada mes o cada año, aparte: sumarlo al pago único daría un número falso. */
  periodicos: { periodo: Periodo; centavos: number; desde: boolean }[];
  /** true si el pago único incluye algún precio de partida. */
  unicoDesde: boolean;
}

export function totalizar(lineas: LineaPedido[]): TotalPedido {
  const total: TotalPedido = { unico: 0, periodicos: [], unicoDesde: false };
  for (const l of lineas) {
    const subtotal = l.cantidad * l.precioCentavos;
    if (l.periodo === null) {
      total.unico += subtotal;
      total.unicoDesde ||= l.desde;
      continue;
    }
    const previo = total.periodicos.find((p) => p.periodo === l.periodo);
    if (previo) {
      previo.centavos += subtotal;
      previo.desde ||= l.desde;
    } else {
      total.periodicos.push({ periodo: l.periodo, centavos: subtotal, desde: l.desde });
    }
  }
  return total;
}

/** "$18,00", "desde $240,00 más desde $20,00 al mes". */
export function textoTotal(t: TotalPedido, moneda: string, corto = false): string {
  const partes = t.periodicos.map((p) =>
    textoPrecio({ precioCentavos: p.centavos, desde: p.desde, periodo: p.periodo }, moneda, corto),
  );
  if (t.unico > 0 || partes.length === 0) {
    partes.unshift(`${t.unicoDesde ? "desde " : ""}${formatearCentavos(t.unico, moneda, corto)}`);
  }
  return partes.join(" más ");
}

const MAX_MENSAJE = 1500;

export function mensajePedido(
  negocio: Pick<Negocio, "nombre" | "moneda" | "tipo">,
  lineas: LineaPedido[],
): string {
  const { nombre, moneda, tipo } = negocio;
  const servicios = tipo === "servicios";
  const cuerpo = lineas
    .map((l) => {
      const cantidad = servicios && l.cantidad === 1 ? "" : `${l.cantidad} x `;
      const subtotal = { ...l, precioCentavos: l.cantidad * l.precioCentavos };
      return `- ${cantidad}${l.titulo}: ${textoPrecio(subtotal, moneda, servicios)}`;
    })
    .join("\n");
  const total = `Total: ${textoTotal(totalizar(lineas), moneda, servicios)}`;
  const texto = servicios
    ? `Hola ${nombre}, vi su lista de precios y me interesa:\n${cuerpo}\n${lineas.length > 1 ? `${total}\n` : ""}¿Cuándo podemos conversar?`
    : `Hola ${nombre}, quiero hacer este pedido:\n${cuerpo}\n${total}\n¿Está disponible?`;
  return texto.length > MAX_MENSAJE ? `${texto.slice(0, MAX_MENSAJE - 1)}…` : texto;
}

export function enlaceWhatsapp(numero: string, texto?: string): string {
  const base = `https://wa.me/${normalizarWhatsapp(numero)}`;
  return texto ? `${base}?text=${encodeURIComponent(texto)}` : base;
}
