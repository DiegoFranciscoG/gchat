import { NEGOCIO_BASE } from "../dominio/negocio.js";
import { huella } from "../dominio/texto.js";
import type { Negocio, Periodo, Producto, Variante } from "../dominio/tipos.js";
import {
  type Db,
  insercionesMultiples,
  MAX_PARAMETROS,
  type Sentencia,
  trozos,
  type Valor,
} from "./db.js";
import { COLUMNAS_NUEVAS, ESQUEMA, sqlColumna } from "./esquema.js";

interface FilaProducto {
  id: string;
  handle: string;
  titulo: string;
  descripcion: string;
  categoria: string | null;
  imagen_url: string | null;
}
interface FilaVariante {
  id: string;
  producto_id: string;
  sku: string | null;
  titulo: string;
  opciones: string;
  precio_centavos: number;
  precio_desde: number;
  periodo: Periodo | null;
  disponible: number;
}

export interface Busqueda {
  consulta?: string;
  categorias?: string[];
  precioMin?: number;
  precioMax?: number;
  desde: number;
  limite: number;
}

export interface ResultadoBusqueda {
  productos: Producto[];
  total: number;
}

export interface ResumenImportacion {
  en: string;
  origen: string;
  huella: string;
  filas: number;
  productos: number;
  variantes: number;
  errores: { fila: number; mensaje: string }[];
}

export async function migrar(db: Db): Promise<void> {
  await db.lote(ESQUEMA.map((sql) => ({ sql })));
  for (const c of COLUMNAS_NUEVAS) {
    const hay = await db.todos<{ name: string }>(`PRAGMA table_info(${c.tabla})`);
    if (hay.some((x) => x.name === c.columna)) continue;
    try {
      await db.lote([{ sql: sqlColumna(c) }]);
    } catch (e) {
      // Otra instancia del Worker pudo agregarla entre la consulta y este paso.
      if (!/duplicate column name/i.test(e instanceof Error ? e.message : String(e))) throw e;
    }
  }
}

export async function guardarNegocio(db: Db, negocio: Negocio, ahora = new Date()): Promise<void> {
  await db.lote([
    {
      sql: `INSERT INTO negocio (id, datos, actualizado_en) VALUES (1, ?, ?)
            ON CONFLICT (id) DO UPDATE SET datos = excluded.datos, actualizado_en = excluded.actualizado_en`,
      params: [JSON.stringify(negocio), ahora.toISOString()],
    },
  ]);
}

export async function leerNegocio(db: Db): Promise<Negocio | null> {
  const fila = await db.primero<{ datos: string }>("SELECT datos FROM negocio WHERE id = 1");
  // Un negocio guardado por una versión anterior no trae los campos nuevos: se completan aquí.
  return fila ? { ...NEGOCIO_BASE, ...(JSON.parse(fila.datos) as Negocio) } : null;
}

/** Reemplaza todo el catálogo en una transacción: la hoja de la pyme es la fuente de verdad. */
export async function reemplazarCatalogo(
  db: Db,
  productos: Producto[],
  resumen: Omit<ResumenImportacion, "productos" | "variantes">,
): Promise<void> {
  const sentencias: Sentencia[] = [
    { sql: "DELETE FROM variante" },
    { sql: "DELETE FROM producto" },
    { sql: "DELETE FROM producto_fts" },
  ];
  sentencias.push(
    ...insercionesMultiples(
      "producto",
      ["id", "handle", "titulo", "descripcion", "categoria", "imagen_url", "posicion"],
      productos.map((p, i) => [
        p.id,
        p.handle,
        p.titulo,
        p.descripcion,
        p.categoria,
        p.imagenUrl,
        i,
      ]),
    ),
    ...insercionesMultiples(
      "variante",
      [
        "id",
        "producto_id",
        "sku",
        "titulo",
        "opciones",
        "precio_centavos",
        "precio_desde",
        "periodo",
        "disponible",
        "posicion",
      ],
      productos.flatMap((p) =>
        p.variantes.map((v, i): Valor[] => [
          v.id,
          p.id,
          v.sku,
          v.titulo,
          JSON.stringify(v.opciones),
          v.precioCentavos,
          v.desde ? 1 : 0,
          v.periodo,
          v.disponible ? 1 : 0,
          i,
        ]),
      ),
    ),
    ...insercionesMultiples(
      "producto_fts",
      ["producto_id", "titulo", "descripcion", "categoria"],
      productos.map((p) => [p.id, p.titulo, p.descripcion, p.categoria ?? ""]),
    ),
  );
  const variantes = productos.reduce((s, p) => s + p.variantes.length, 0);
  sentencias.push({
    sql: `INSERT INTO importacion (en, origen, huella, filas, productos, variantes, errores)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
    params: [
      resumen.en,
      resumen.origen,
      resumen.huella,
      resumen.filas,
      productos.length,
      variantes,
      JSON.stringify(resumen.errores.slice(0, 200)),
    ],
  });
  await db.lote(sentencias);
}

export async function ultimaImportacion(db: Db): Promise<ResumenImportacion | null> {
  const fila = await db.primero<Omit<ResumenImportacion, "errores"> & { errores: string }>(
    "SELECT en, origen, huella, filas, productos, variantes, errores FROM importacion ORDER BY id DESC LIMIT 1",
  );
  return fila ? { ...fila, errores: JSON.parse(fila.errores) } : null;
}

export function huellaCsv(texto: string): string {
  return huella(texto);
}

async function conVariantes(db: Db, filas: FilaProducto[]): Promise<Producto[]> {
  if (filas.length === 0) return [];
  const variantes: FilaVariante[] = [];
  for (const grupo of trozos(
    filas.map((f) => f.id),
    MAX_PARAMETROS,
  )) {
    variantes.push(
      ...(await db.todos<FilaVariante>(
        `SELECT id, producto_id, sku, titulo, opciones, precio_centavos, precio_desde, periodo, disponible FROM variante
         WHERE producto_id IN (${grupo.map(() => "?").join(", ")}) ORDER BY posicion`,
        grupo,
      )),
    );
  }
  const porProducto = new Map<string, Variante[]>();
  for (const v of variantes) {
    const lista = porProducto.get(v.producto_id) ?? [];
    lista.push({
      id: v.id,
      sku: v.sku,
      titulo: v.titulo,
      opciones: JSON.parse(v.opciones) as [string, string][],
      precioCentavos: v.precio_centavos,
      desde: v.precio_desde === 1,
      periodo: v.periodo,
      disponible: v.disponible === 1,
    });
    porProducto.set(v.producto_id, lista);
  }
  return filas.map((f) => ({
    id: f.id,
    handle: f.handle,
    titulo: f.titulo,
    descripcion: f.descripcion,
    categoria: f.categoria,
    imagenUrl: f.imagen_url,
    variantes: porProducto.get(f.id) ?? [],
  }));
}

// Palabras que no dicen qué se busca: "necesito una página web para mi negocio" es "página web negocio".
const VACIAS = new Set(
  "a al con de del el en es la las lo los me mi mis o para por que se su sus tu tus un una unas unos y busco necesito quiero".split(
    " ",
  ),
);

/**
 * Palabras de la consulta para FTS5, con plural simple del español ("panes" → "pan"). Las de más de
 * tres letras buscan por prefijo; las cortas, exactas: "bot" no debe traer "botón".
 */
export function consultaFts(texto: string, modo: "y" | "o"): string | null {
  const todas = texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((p) => p.length > 0);
  const utiles = todas.filter((p) => !VACIAS.has(p));
  const palabras = (utiles.length ? utiles : todas).slice(0, 8).map((p) => {
    if (p.length > 4 && p.endsWith("es")) return p.slice(0, -2);
    if (p.length > 3 && p.endsWith("s")) return p.slice(0, -1);
    return p;
  });
  if (palabras.length === 0) return null;
  return palabras
    .map((p) => (p.length > 3 ? `"${p}"*` : `"${p}"`))
    .join(modo === "y" ? " " : " OR ");
}

function filtros(b: Busqueda): { sql: string; params: Valor[] } {
  const partes: string[] = [];
  const params: Valor[] = [];
  const categorias = (b.categorias ?? []).slice(0, 20).map((c) => c.toLowerCase());
  if (categorias.length > 0) {
    partes.push(`lower(p.categoria) IN (${categorias.map(() => "?").join(", ")})`);
    params.push(...categorias);
  }
  if (b.precioMin !== undefined || b.precioMax !== undefined) {
    partes.push(
      "EXISTS (SELECT 1 FROM variante v WHERE v.producto_id = p.id AND v.precio_centavos BETWEEN ? AND ?)",
    );
    params.push(b.precioMin ?? 0, b.precioMax ?? Number.MAX_SAFE_INTEGER);
  }
  return { sql: partes.length ? ` AND ${partes.join(" AND ")}` : "", params };
}

const COLUMNAS = "p.id, p.handle, p.titulo, p.descripcion, p.categoria, p.imagen_url";

export async function buscar(db: Db, b: Busqueda): Promise<ResultadoBusqueda> {
  const f = filtros(b);
  const consultaY = b.consulta ? consultaFts(b.consulta, "y") : null;
  if (!consultaY) {
    const filas = await db.todos<FilaProducto>(
      `SELECT ${COLUMNAS} FROM producto p WHERE 1 = 1${f.sql} ORDER BY p.posicion LIMIT ? OFFSET ?`,
      [...f.params, b.limite, b.desde],
    );
    const total = await db.primero<{ n: number }>(
      `SELECT count(*) AS n FROM producto p WHERE 1 = 1${f.sql}`,
      f.params,
    );
    return { productos: await conVariantes(db, filas), total: total?.n ?? 0 };
  }
  const intentar = async (consulta: string) => {
    const filas = await db.todos<FilaProducto>(
      `SELECT ${COLUMNAS} FROM producto_fts JOIN producto p ON p.id = producto_fts.producto_id
       WHERE producto_fts MATCH ?${f.sql}
       ORDER BY bm25(producto_fts, 0.0, 5.0, 1.0, 2.0), p.posicion LIMIT ? OFFSET ?`,
      [consulta, ...f.params, b.limite, b.desde],
    );
    const total = await db.primero<{ n: number }>(
      `SELECT count(*) AS n FROM producto_fts JOIN producto p ON p.id = producto_fts.producto_id
       WHERE producto_fts MATCH ?${f.sql}`,
      [consulta, ...f.params],
    );
    return { filas, total: total?.n ?? 0 };
  };
  let r = await intentar(consultaY);
  // Si ninguna fila tiene todas las palabras, se aceptan filas con alguna (más resultados, menos precisos).
  const consultaO = consultaFts(b.consulta ?? "", "o");
  if (r.total === 0 && consultaO && consultaO !== consultaY) r = await intentar(consultaO);
  return { productos: await conVariantes(db, r.filas), total: r.total };
}

/** Busca por id de producto o de variante. Devuelve los productos y los ids que no existen. */
export async function porIds(
  db: Db,
  ids: string[],
): Promise<{ productos: Producto[]; faltantes: string[] }> {
  const unicos = [...new Set(ids)];
  const encontrados = new Map<string, string>(); // id pedido → id de producto
  for (const grupo of trozos(unicos, MAX_PARAMETROS / 2)) {
    const marcas = grupo.map(() => "?").join(", ");
    const filas = await db.todos<{ pedido: string; producto_id: string }>(
      `SELECT id AS pedido, id AS producto_id FROM producto WHERE id IN (${marcas})
       UNION ALL SELECT id AS pedido, producto_id FROM variante WHERE id IN (${marcas})`,
      [...grupo, ...grupo],
    );
    for (const f of filas) encontrados.set(f.pedido, f.producto_id);
  }
  const idsProducto = [
    ...new Set(unicos.filter((i) => encontrados.has(i)).map((i) => encontrados.get(i) as string)),
  ];
  const filas: FilaProducto[] = [];
  for (const grupo of trozos(idsProducto, MAX_PARAMETROS)) {
    filas.push(
      ...(await db.todos<FilaProducto>(
        `SELECT ${COLUMNAS} FROM producto p WHERE p.id IN (${grupo.map(() => "?").join(", ")}) ORDER BY p.posicion`,
        grupo,
      )),
    );
  }
  return {
    productos: await conVariantes(db, filas),
    faltantes: unicos.filter((i) => !encontrados.has(i)),
  };
}

export async function porHandle(db: Db, handle: string): Promise<Producto | null> {
  const filas = await db.todos<FilaProducto>(
    `SELECT ${COLUMNAS} FROM producto p WHERE p.handle = ?`,
    [handle],
  );
  return (await conVariantes(db, filas))[0] ?? null;
}

export async function categorias(db: Db): Promise<string[]> {
  const filas = await db.todos<{ categoria: string }>(
    "SELECT categoria FROM producto WHERE categoria IS NOT NULL GROUP BY lower(categoria) ORDER BY min(posicion)",
  );
  return filas.map((f) => f.categoria);
}

export async function variantesPorId(
  db: Db,
  ids: string[],
): Promise<Map<string, { variante: Variante; producto: string }>> {
  const salida = new Map<string, { variante: Variante; producto: string }>();
  const { productos } = await porIds(db, ids);
  for (const p of productos) {
    for (const v of p.variantes)
      if (ids.includes(v.id)) salida.set(v.id, { variante: v, producto: p.titulo });
  }
  return salida;
}
