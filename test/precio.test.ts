import { describe, expect, it } from "vitest";
import { aCentavos, formatearCentavos, PrecioInvalido } from "../src/dominio/precio.js";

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
