/**
 * Enlaces "click to chat" de WhatsApp (https://wa.me/<número>?text=<mensaje>). El pedido se
 * cierra en el chat del negocio, como ya venden hoy: GChat no cobra ni guarda datos del cliente.
 */
import { formatearCentavos } from "../dominio/precio.js";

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

export interface LineaPedido {
  titulo: string;
  cantidad: number;
  precioCentavos: number;
}

const MAX_MENSAJE = 1500;

export function mensajePedido(negocio: string, lineas: LineaPedido[], moneda = "USD"): string {
  const total = lineas.reduce((s, l) => s + l.cantidad * l.precioCentavos, 0);
  const cuerpo = lineas
    .map(
      (l) =>
        `- ${l.cantidad} x ${l.titulo}: ${formatearCentavos(l.cantidad * l.precioCentavos, moneda)}`,
    )
    .join("\n");
  const texto = `Hola ${negocio}, quiero hacer este pedido:\n${cuerpo}\nTotal: ${formatearCentavos(total, moneda)}\n¿Está disponible?`;
  return texto.length > MAX_MENSAJE ? `${texto.slice(0, MAX_MENSAJE - 1)}…` : texto;
}

export function enlaceWhatsapp(numero: string, texto?: string): string {
  const base = `https://wa.me/${normalizarWhatsapp(numero)}`;
  return texto ? `${base}?text=${encodeURIComponent(texto)}` : base;
}
