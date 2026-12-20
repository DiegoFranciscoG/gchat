/**
 * Precios escritos como los escribe una pyme en una hoja de cálculo: "$12,50", "12.5",
 * "1.250,00", "USD 3". Se convierten a centavos enteros para no arrastrar errores de coma
 * flotante.
 */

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

const formato = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD" });

export function formatearCentavos(centavos: number, moneda = "USD"): string {
  if (moneda === "USD") return formato.format(centavos / 100);
  return new Intl.NumberFormat("es-EC", { style: "currency", currency: moneda }).format(
    centavos / 100,
  );
}
