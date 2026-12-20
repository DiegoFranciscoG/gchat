import { describe, expect, it } from "vitest";
import {
  enlaceWhatsapp,
  mensajePedido,
  NumeroInvalido,
  normalizarWhatsapp,
} from "../src/whatsapp/enlace.js";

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
    const texto = mensajePedido("Dulces", [
      { titulo: "Pan de yuca", cantidad: 4, precioCentavos: 35 },
      { titulo: "Café", cantidad: 1, precioCentavos: 175 },
    ]);
    expect(texto).toContain("- 4 x Pan de yuca: $1,40");
    expect(texto).toContain("Total: $3,15");
    const url = new URL(enlaceWhatsapp("0991234567", texto));
    expect(url.origin + url.pathname).toBe("https://wa.me/593991234567");
    expect(url.searchParams.get("text")).toBe(texto);
    expect(enlaceWhatsapp("0991234567")).toBe("https://wa.me/593991234567");
  });

  it("corta mensajes muy largos", () => {
    const lineas = Array.from({ length: 40 }, () => ({
      titulo: "x".repeat(60),
      cantidad: 1,
      precioCentavos: 100,
    }));
    expect(mensajePedido("N", lineas).length).toBeLessThanOrEqual(1500);
  });
});
