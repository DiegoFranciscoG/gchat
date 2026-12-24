import { describe, expect, it } from "vitest";
import {
  enlaceWhatsapp,
  mensajePedido,
  NumeroInvalido,
  normalizarWhatsapp,
  textoTotal,
  totalizar,
} from "../src/whatsapp/enlace.js";

const TIENDA = { nombre: "Dulces", moneda: "USD", tipo: "tienda" } as const;
const SERVICIOS = { nombre: "Taller", moneda: "USD", tipo: "servicios" } as const;
const FIJO = { desde: false, periodo: null };

describe("WhatsApp", () => {
  it.each([
    ["0991234567", "593991234567"],
    ["+593 99 123 4567", "593991234567"],
    ["(07) 283-0000", "59372830000"],
    ["14155550123", "14155550123"],
  ])("normaliza %s", (e, s) => {
    expect(normalizarWhatsapp(e)).toBe(s);
  });

  it.each(["abc", "5930991234567", "09912", "0123456789012345"])("rechaza %s", (e) => {
    expect(() => normalizarWhatsapp(e)).toThrow(NumeroInvalido);
  });

  it("arma el enlace con el mensaje codificado", () => {
    const texto = mensajePedido(TIENDA, [
      { titulo: "Pan de yuca", cantidad: 4, precioCentavos: 35, ...FIJO },
      { titulo: "Café", cantidad: 1, precioCentavos: 175, ...FIJO },
    ]);
    expect(texto).toContain("- 4 x Pan de yuca: $1,40");
    expect(texto).toContain("Total: $3,15");
    const url = new URL(enlaceWhatsapp("0991234567", texto));
    expect(url.origin + url.pathname).toBe("https://wa.me/593991234567");
    expect(url.searchParams.get("text")).toBe(texto);
    expect(enlaceWhatsapp("0991234567")).toBe("https://wa.me/593991234567");
  });

  it("en servicios pregunta por una conversación y no pone cantidad ni total de una sola línea", () => {
    expect(
      mensajePedido(SERVICIOS, [
        { titulo: "Página web", cantidad: 1, precioCentavos: 24000, desde: true, periodo: null },
      ]),
    ).toBe(
      "Hola Taller, vi su lista de precios y me interesa:\n- Página web: desde $240\n¿Cuándo podemos conversar?",
    );
  });

  it("no suma lo mensual con el pago único", () => {
    const lineas = [
      { titulo: "Web", cantidad: 1, precioCentavos: 24000, desde: true, periodo: null },
      { titulo: "Soporte", cantidad: 2, precioCentavos: 2000, desde: false, periodo: "mes" },
      { titulo: "Respaldo", cantidad: 1, precioCentavos: 500, desde: true, periodo: "mes" },
      { titulo: "Dominio", cantidad: 1, precioCentavos: 1500, desde: false, periodo: "ano" },
    ] as const;
    const total = totalizar([...lineas]);
    expect(total).toEqual({
      unico: 24000,
      unicoDesde: true,
      periodicos: [
        { periodo: "mes", centavos: 4500, desde: true },
        { periodo: "ano", centavos: 1500, desde: false },
      ],
    });
    expect(textoTotal(total, "USD", true)).toBe("desde $240 más desde $45 al mes más $15 al año");
    expect(mensajePedido(SERVICIOS, [...lineas])).toContain("- 2 x Soporte: $40 al mes");
    expect(textoTotal(totalizar([lineas[1]]), "USD")).toBe("$40,00 al mes");
    expect(textoTotal(totalizar([]), "USD")).toBe("$0,00");
  });

  it("corta mensajes muy largos", () => {
    const lineas = Array.from({ length: 40 }, () => ({
      titulo: "x".repeat(60),
      cantidad: 1,
      precioCentavos: 100,
      ...FIJO,
    }));
    expect(mensajePedido(TIENDA, lineas).length).toBeLessThanOrEqual(1500);
  });
});
