import { describe, expect, it } from "vitest";
import { importarCatalogo, interpretarDisponible, MAX_FILAS } from "../src/importar/catalogo.js";
import { CSV } from "./ayuda.js";

describe("importarCatalogo", () => {
  it("agrupa variantes por nombre y reporta filas con errores", () => {
    const r = importarCatalogo(CSV);
    expect(r.filasLeidas).toBe(13);
    expect(r.productos).toHaveLength(8);
    const torta = r.productos.find((p) => p.handle === "torta-de-chocolate");
    expect(torta?.variantes.map((v) => [v.titulo, v.precioCentavos])).toEqual([
      ["Mediana (12 porciones)", 1800],
      ["Grande (20 porciones)", 2850],
    ]);
    expect(torta?.variantes[0]?.opciones).toEqual([["Tamaño", "Mediana (12 porciones)"]]);
    const helado = r.productos.find((p) => p.handle === "helado-de-paila");
    expect(helado?.variantes.find((v) => v.sku === "HEL-GUA")?.disponible).toBe(false);
    expect(r.errores).toEqual([{ fila: 14, mensaje: 'precio no numérico: "doce"' }]);
  });

  it("produce ids estables entre importaciones", () => {
    const a = importarCatalogo(CSV).productos.map((p) => [p.id, p.variantes.map((v) => v.id)]);
    const b = importarCatalogo(CSV).productos.map((p) => [p.id, p.variantes.map((v) => v.id)]);
    expect(a).toEqual(b);
  });

  it("exige las columnas nombre y precio", () => {
    expect(importarCatalogo("titulo,costo\nPan,1").errores).toEqual([
      { fila: 1, mensaje: 'falta la columna "precio"' },
    ]);
    expect(importarCatalogo("").errores[0]?.mensaje).toBe("archivo vacío");
  });

  it("acepta columnas opcion:<Nombre>, id propio e imágenes https", () => {
    const r = importarCatalogo(
      "id,nombre,precio,opcion:Color,imagen\nbuzo-1,Buzo,20,Rojo,https://img.example/b.jpg\nbuzo-1,Buzo,20,Azul,https://img.example/b.jpg",
    );
    expect(r.errores).toEqual([]);
    expect(r.productos[0]?.handle).toBe("buzo-1");
    expect(r.productos[0]?.variantes.map((v) => v.titulo)).toEqual(["Rojo", "Azul"]);
    expect(r.productos[0]?.imagenUrl).toBe("https://img.example/b.jpg");
  });

  it("rechaza filas inválidas sin detener el resto", () => {
    const r = importarCatalogo(
      [
        "nombre,precio,imagen,sku,talla",
        ",5,,,",
        "Gorra,5,http://inseguro.example/g.jpg,,",
        "Gorra,5,,G1,M",
        "Gorra,6,,G1,L",
        "Gorra,7,,G2,M",
        "!!!,5,,,",
        "Media,2,,,",
        ",,,,",
      ].join("\n"),
    );
    expect(r.errores.map((e) => [e.fila, e.mensaje])).toEqual([
      [2, "falta el nombre"],
      [3, "la imagen debe ser un enlace https"],
      [5, "sku repetido: G1"],
      [6, 'variante repetida de "Gorra"'],
      [7, "el nombre no tiene letras ni números"],
    ]);
    expect(r.productos.map((p) => p.titulo)).toEqual(["Gorra", "Media"]);
  });

  it("limpia caracteres invisibles que podrían esconder instrucciones", () => {
    const r = importarCatalogo("nombre,precio,descripcion\nPan,1,Rico\u200b\u202e pan\u0007");
    expect(r.productos[0]?.descripcion).toBe("Rico pan");
  });

  it("limita el número de filas", () => {
    const filas = ["nombre,precio", ...Array.from({ length: MAX_FILAS + 1 }, (_, i) => `P${i},1`)];
    expect(importarCatalogo(filas.join("\n")).errores[0]?.mensaje).toContain("máximo");
  });

  it.each([
    ["", true],
    ["si", true],
    ["Sí", true],
    ["3", true],
    ["0", false],
    ["agotado", false],
    ["No", false],
  ])("disponible %j → %s", (v, esperado) => {
    expect(interpretarDisponible(v)).toBe(esperado);
  });
});
