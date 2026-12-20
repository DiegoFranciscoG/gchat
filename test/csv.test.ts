import { describe, expect, it } from "vitest";
import { CsvInvalido, detectarSeparador, leerCsv } from "../src/importar/csv.js";

describe("leerCsv", () => {
  it("lee comillas, comillas escapadas y saltos de línea dentro del campo", () => {
    const texto =
      'nombre,descripcion\r\n"Torta ""especial""","línea 1\nlínea 2"\r\nPan,  con espacios  \n';
    expect(leerCsv(texto)).toEqual([
      ["nombre", "descripcion"],
      ['Torta "especial"', "línea 1\nlínea 2"],
      ["Pan", "con espacios"],
    ]);
  });

  it("detecta punto y coma (Excel en español) y quita el BOM", () => {
    const texto = "\uFEFFnombre;precio\nPan;0,35";
    expect(detectarSeparador(texto)).toBe(";");
    expect(leerCsv(texto)).toEqual([
      ["nombre", "precio"],
      ["Pan", "0,35"],
    ]);
  });

  it("ignora líneas vacías y acepta archivo sin salto final", () => {
    expect(leerCsv("a,b\n\n1,2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("no cuenta separadores dentro de comillas al detectar", () => {
    expect(detectarSeparador('"a;b;c",d\n')).toBe(",");
  });

  it("rechaza comillas sin cerrar y comillas en medio de un campo", () => {
    expect(() => leerCsv('a\n"sin cerrar')).toThrow(CsvInvalido);
    expect(() => leerCsv('a\nab"c"')).toThrow(CsvInvalido);
  });
});
