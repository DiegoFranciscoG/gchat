/**
 * Precios escritos como los escribe una pyme en una hoja de cálculo: "$12,50", "12.5",
 * "1.250,00", "USD 3", "desde $240", "desde $20 al mes". Se convierten a centavos enteros para no
 * arrastrar errores de coma flotante.
 */
import type { Periodo, Precio } from "./tipos.js";

const MAXIMO_CENTAVOS = 100_000_000; // USD 1.000.000

export class PrecioInvalido extends Error {}

export function aCentavos(texto: string): number {
  const limpio = texto
    .replace(/usd|us\$|\$|dólares|dolares/gi, "")
    .replace(/\s+/g, "")
    .trim();
  if (limpio === "") throw new PrecioInvalido("precio vacío");
  if (!/^\d[\d.,]*$/.test(limpio)) throw new PrecioInvalido(`precio no numérico: "${texto}"`);

  const normal = normalizarSeparadores(limpio);
  const partes = normal.split(".");
  if (partes.length > 2) throw new PrecioInvalido(`precio ambiguo: "${texto}"`);
  const entero = partes[0] ?? "";
  const decimales = partes[1] ?? "";
  if (decimales.length > 2) throw new PrecioInvalido(`más de 2 decimales: "${texto}"`);

  const centavos = Number(entero) * 100 + Number(decimales.padEnd(2, "0") || "0");
  if (!Number.isSafeInteger(centavos) || centavos <= 0) {
    throw new PrecioInvalido(`el precio debe ser mayor a 0: "${texto}"`);
  }
  if (centavos > MAXIMO_CENTAVOS) throw new PrecioInvalido(`precio demasiado alto: "${texto}"`);
  return centavos;
}

const DESDE = /^\s*(?:desde|a\s+partir\s+de)\b/i;
const PERIODOS: [RegExp, Periodo][] = [
  [/(?:\/|\bal|\bpor|\bcada)\s*mes\s*$|\bmensual(?:es)?\s*$/i, "mes"],
  [/(?:\/|\bal|\bpor|\bcada)\s*año\s*$|\banual(?:es)?\s*$/i, "ano"],
];

/** Lee la celda completa: si es un precio de partida, cuánto es y cada cuánto se cobra. */
export function leerPrecio(texto: string): Precio {
  let resto = texto.normalize("NFC").trim();
  const desde = DESDE.test(resto);
  resto = resto.replace(DESDE, "");
  let periodo: Periodo | null = null;
  for (const [patron, valor] of PERIODOS) {
    if (patron.test(resto)) {
      periodo = valor;
      resto = resto.replace(patron, "");
      break;
    }
  }
  try {
    return { precioCentavos: aCentavos(resto), desde, periodo };
  } catch (e) {
    // El aviso cita la celda como la escribió la persona, no el pedazo que quedó.
    if (e instanceof PrecioInvalido && resto.trim() !== texto.trim()) {
      throw new PrecioInvalido(`precio no reconocido: "${texto.trim()}"`);
    }
    throw e;
  }
}

/** Deja solo un punto como separador decimal. */
function normalizarSeparadores(s: string): string {
  const coma = s.lastIndexOf(",");
  const punto = s.lastIndexOf(".");
  if (coma >= 0 && punto >= 0) {
    // El separador que aparece al final es el decimal: "1.250,50" o "1,250.50".
    const decimal = coma > punto ? "," : ".";
    const miles = decimal === "," ? "." : ",";
    return s.split(miles).join("").replace(decimal, ".");
  }
  const sep = coma >= 0 ? "," : punto >= 0 ? "." : "";
  if (sep === "") return s;
  const trozos = s.split(sep);
  // "1,250" o "1.250.000": separador de miles (grupos de 3 después del primero).
  if (
    trozos.length > 1 &&
    trozos.slice(1).every((t) => t.length === 3) &&
    (trozos[0] ?? "").length <= 3
  ) {
    return trozos.join("");
  }
  if (trozos.length === 2) return trozos.join(".");
  return s; // varios separadores sin patrón de miles: se rechaza más arriba
}

const formatos = new Map<string, Intl.NumberFormat>();

/** `corto` quita los decimales de los montos enteros: "$240" en lugar de "$240,00". */
export function formatearCentavos(centavos: number, moneda = "USD", corto = false): string {
  const clave = `${moneda}${corto ? "-corto" : ""}`;
  let formato = formatos.get(clave);
  if (!formato) {
    formato = new Intl.NumberFormat("es-EC", {
      style: "currency",
      currency: moneda,
      trailingZeroDisplay: corto ? "stripIfInteger" : "auto",
    });
    formatos.set(clave, formato);
  }
  return formato.format(centavos / 100);
}

export const COBRO: Record<Periodo, string> = { mes: "al mes", ano: "al año" };

/** "$18,00", "desde $240", "desde $20 al mes". */
export function textoPrecio(p: Precio, moneda = "USD", corto = false): string {
  return [
    p.desde ? "desde" : "",
    formatearCentavos(p.precioCentavos, moneda, corto),
    p.periodo ? COBRO[p.periodo] : "",
  ]
    .filter(Boolean)
    .join(" ");
}
