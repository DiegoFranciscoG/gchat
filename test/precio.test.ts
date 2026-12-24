import { describe, expect, it } from "vitest";
import {
  aCentavos,
  formatearCentavos,
  leerPrecio,
  PrecioInvalido,
  textoPrecio,
} from "../src/dominio/precio.js";

describe("aCentavos", () => {
  it.each([
    ["12", 1200],
    ["12,5", 1250],
    ["12.50", 1250],
    ["$ 0,35", 35],
    ["USD 3", 300],
    ["3 dólares", 300],
    ["1.250,50", 125050],
    ["1,250.50", 125050],
    ["1,250", 125000],
    ["999.999,99", 99999999],
    ["12,505", 1250500],
  ])("%s → %d", (entrada, esperado) => {
    expect(aCentavos(entrada)).toBe(esperado);
  });

  it.each(["", "doce", "-5", "0", "0,00", "12,345,6", "1.2.3", "2.000.000,00"])(
    "rechaza %j",
    (e) => {
      expect(() => aCentavos(e)).toThrow(PrecioInvalido);
    },
  );

  it("formatea en español de Ecuador", () => {
    expect(formatearCentavos(125050)).toBe("$1.250,50");
    expect(formatearCentavos(35)).toBe("$0,35");
    expect(formatearCentavos(100, "EUR")).toContain("1,00");
  });
});

describe("leerPrecio", () => {
  it.each([
    ["$18,00", 1800, false, null],
    ["desde $240", 24000, true, null],
    ["Desde 1.250,50", 125050, true, null],
    ["a partir de USD 60", 6000, true, null],
    ["desde $20 al mes", 2000, true, "mes"],
    ["$20/mes", 2000, false, "mes"],
    ["20 dólares mensuales", 2000, false, "mes"],
    ["$15 por año", 1500, false, "ano"],
    ["15 anual", 1500, false, "ano"],
  ])("%s", (texto, precioCentavos, desde, periodo) => {
    expect(leerPrecio(texto)).toEqual({ precioCentavos, desde, periodo });
  });

  it.each(["desde", "desde consultar", "al mes", "desde $0", "desdeñable 5"])("rechaza %j", (t) => {
    expect(() => leerPrecio(t)).toThrow(PrecioInvalido);
  });

  it("el aviso cita la celda como la escribió la persona", () => {
    expect(() => leerPrecio("desde consultar al mes")).toThrow('"desde consultar al mes"');
  });

  it("lo que se lee se puede volver a escribir", () => {
    for (const t of ["desde $240", "desde $20 al mes", "$15 al año", "$1.250,50"]) {
      expect(textoPrecio(leerPrecio(t), "USD", true)).toBe(t);
    }
    expect(textoPrecio(leerPrecio("desde 240"))).toBe("desde $240,00");
  });
});
