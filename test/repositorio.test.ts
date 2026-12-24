import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type D1Like, type D1Stmt, DbD1 } from "../src/almacen/d1.js";
import { insercionesMultiples, MAX_PARAMETROS, type Valor } from "../src/almacen/db.js";
import { columnasComoArchivo, ESQUEMA, esquemaComoArchivo } from "../src/almacen/esquema.js";
import {
  buscar,
  categorias,
  consultaFts,
  leerNegocio,
  migrar,
  porHandle,
  porIds,
  ultimaImportacion,
} from "../src/almacen/repositorio.js";
import { DbNode } from "../src/almacen/sqlite-node.js";
import { importarCsv } from "../src/servicio.js";
import { dbConCatalogo } from "./ayuda.js";

describe("repositorio", () => {
  it("busca con tildes, plurales y orden por relevancia", async () => {
    const db = await dbConCatalogo();
    const nombres = async (q: string) =>
      (await buscar(db, { consulta: q, desde: 0, limite: 10 })).productos.map((p) => p.titulo);
    expect((await nombres("tortas")).sort()).toEqual([
      "Torta de chocolate",
      "Torta de tres leches",
    ]);
    expect((await nombres("torta chocolate"))[0]).toBe("Torta de chocolate");
    expect(await nombres("CAFE")).toEqual(["Café de altura"]);
    expect(await nombres("panes")).toContain("Pan de yuca");
    // Ninguna fila tiene las dos palabras: se cae a OR.
    expect((await nombres("chocolate morocho")).sort()).toEqual(["Morocho", "Torta de chocolate"]);
    expect(await nombres("bicicleta")).toEqual([]);
    expect(await nombres("***")).toHaveLength(8); // sin palabras útiles = lista completa
  });

  it("filtra por categoría y precio, y pagina", async () => {
    const db = await dbConCatalogo();
    const r = await buscar(db, { categorias: ["BEBIDAS"], desde: 0, limite: 10 });
    expect(r.productos.map((p) => p.titulo)).toEqual(["Café de altura", "Morocho"]);
    const baratos = await buscar(db, { precioMin: 0, precioMax: 130, desde: 0, limite: 10 });
    expect(baratos.productos.map((p) => p.titulo)).toEqual(["Pan de yuca", "Empanada de viento"]);
    const pagina2 = await buscar(db, { desde: 2, limite: 2 });
    expect(pagina2.total).toBe(8);
    expect(pagina2.productos.map((p) => p.titulo)).toEqual(["Pan de yuca", "Empanada de viento"]);
    expect(await categorias(db)).toEqual(["Tortas", "Panadería", "Postres", "Bebidas"]);
  });

  it("encuentra por id de producto o de variante y avisa los faltantes", async () => {
    const db = await dbConCatalogo();
    const torta = await porHandle(db, "torta-de-chocolate");
    const variante = torta?.variantes[1]?.id as string;
    const r = await porIds(db, [variante, torta?.id as string, "prod_no_existe"]);
    expect(r.productos.map((p) => p.handle)).toEqual(["torta-de-chocolate"]);
    expect(r.faltantes).toEqual(["prod_no_existe"]);
    expect(await porHandle(db, "no-existe")).toBeNull();
  });

  it("guarda el negocio normalizado y el registro de importación", async () => {
    const db = await dbConCatalogo();
    expect((await leerNegocio(db))?.whatsapp).toBe("593990000000");
    const imp = await ultimaImportacion(db);
    expect(imp).toMatchObject({ origen: "prueba", filas: 13, productos: 8, variantes: 12 });
    expect(imp?.errores).toHaveLength(1);
  });

  it("reimportar reemplaza el catálogo sin duplicar el índice de búsqueda", async () => {
    const db = await dbConCatalogo();
    await importarCsv(db, "nombre,precio\nPan de yuca,0.40", "prueba");
    const r = await buscar(db, { consulta: "yuca", desde: 0, limite: 10 });
    expect(r.total).toBe(1);
    expect(r.productos[0]?.variantes[0]?.precioCentavos).toBe(40);
    expect((await buscar(db, { desde: 0, limite: 10 })).total).toBe(1);
  });

  it("revierte la transacción si una sentencia falla", async () => {
    const db = await dbConCatalogo();
    await expect(
      db.lote([
        { sql: "DELETE FROM producto_fts" },
        { sql: "INSERT INTO tabla_que_no_existe VALUES (1)" },
      ]),
    ).rejects.toThrow();
    expect((await buscar(db, { consulta: "torta", desde: 0, limite: 5 })).total).toBe(2);
  });

  it("parte las inserciones para no pasar el límite de parámetros de D1", () => {
    const filas: Valor[][] = Array.from({ length: 70 }, (_, i) => [i, `p${i}`, null]);
    const s = insercionesMultiples("t", ["a", "b", "c"], filas);
    expect(s.every((x) => (x.params?.length ?? 0) <= MAX_PARAMETROS)).toBe(true);
    expect(s.reduce((n, x) => n + (x.params?.length ?? 0), 0)).toBe(210);
  });

  it("consultaFts escapa la entrada y arma prefijos", () => {
    expect(consultaFts('torta" OR 1=1 --', "y")).toBe('"torta"* "or" "1" "1"');
    expect(consultaFts("necesito una web para mi negocio", "y")).toBe('"web" "negocio"*');
    expect(consultaFts("para mi", "y")).toBe('"para"* "mi"');
    expect(consultaFts("flores rosas", "o")).toBe('"flor"* OR "rosa"*');
    expect(consultaFts("  ", "y")).toBeNull();
  });

  it("la migración de D1 coincide con el esquema del código", () => {
    expect(readFileSync("migraciones/0001_inicial.sql", "utf8")).toBe(esquemaComoArchivo());
    expect(readFileSync("migraciones/0002_precios_desde.sql", "utf8")).toBe(columnasComoArchivo());
  });

  it("actualiza una base creada por la versión anterior sin perder el catálogo", async () => {
    const db = new DbNode(":memory:");
    await db.lote(ESQUEMA.map((sql) => ({ sql })));
    await db.lote([
      { sql: `INSERT INTO negocio VALUES (1, '{"nombre":"Vieja","moneda":"USD"}', '2026-12-20')` },
      { sql: "INSERT INTO producto VALUES ('p1', 'pan', 'Pan', '', NULL, NULL, 0)" },
      { sql: "INSERT INTO variante VALUES ('v1', 'p1', NULL, 'Pan', '[]', 35, 1, 0)" },
    ]);
    await migrar(db);
    await migrar(db); // repetirla no falla ni duplica columnas
    expect((await porHandle(db, "pan"))?.variantes[0]).toMatchObject({
      precioCentavos: 35,
      desde: false,
      periodo: null,
    });
    expect(await leerNegocio(db)).toMatchObject({ nombre: "Vieja", tipo: "tienda", redes: [] });
  });

  it("si otra instancia agregó la columna un instante antes, sigue; otros errores sí se ven", async () => {
    const conError = (mensaje: string) => ({
      todos: async () => [],
      primero: async () => null,
      lote: async (s: { sql: string }[]) => {
        if (s[0]?.sql.startsWith("ALTER")) throw new Error(mensaje);
      },
    });
    await expect(migrar(conError("duplicate column name: periodo"))).resolves.toBeUndefined();
    await expect(migrar(conError("disco lleno"))).rejects.toThrow("disco lleno");
  });

  it("el adaptador de D1 traduce las llamadas (probado sobre SQLite)", async () => {
    const real = new DbNode(":memory:");
    const stmt = (sql: string, valores: Valor[] = []): D1Stmt => ({
      bind: (...v: Valor[]) => stmt(sql, v),
      all: async <T>() => ({ results: (await real.todos<T>(sql, valores)) as T[] }),
      first: async <T>() => real.primero<T>(sql, valores),
      // @ts-expect-error: dato interno para el batch falso
      _s: { sql, params: valores },
    });
    const d1: D1Like = {
      prepare: (sql) => stmt(sql),
      batch: async (lista) =>
        real.lote(lista.map((x) => (x as unknown as { _s: { sql: string; params: Valor[] } })._s)),
    };
    const db = new DbD1(d1);
    await migrar(db);
    await importarCsv(db, "nombre,precio\nPan,1", "d1");
    expect((await buscar(db, { consulta: "pan", desde: 0, limite: 5 })).total).toBe(1);
    expect(await db.primero<{ n: number }>("SELECT count(*) AS n FROM variante")).toEqual({ n: 1 });
  });
});
