/**
 * Esquema de la base. Es la misma para SQLite en Node y para D1; migraciones/0001_inicial.sql
 * tiene el mismo contenido (una prueba verifica que no se separen).
 */
export const ESQUEMA: string[] = [
  `CREATE TABLE IF NOT EXISTS negocio (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  datos TEXT NOT NULL CHECK (json_valid(datos)),
  actualizado_en TEXT NOT NULL
)`,
  `CREATE TABLE IF NOT EXISTS producto (
  id TEXT PRIMARY KEY,
  handle TEXT NOT NULL UNIQUE,
  titulo TEXT NOT NULL,
  descripcion TEXT NOT NULL DEFAULT '',
  categoria TEXT,
  imagen_url TEXT,
  posicion INTEGER NOT NULL
)`,
  `CREATE TABLE IF NOT EXISTS variante (
  id TEXT PRIMARY KEY,
  producto_id TEXT NOT NULL REFERENCES producto(id) ON DELETE CASCADE,
  sku TEXT UNIQUE,
  titulo TEXT NOT NULL,
  opciones TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(opciones)),
  precio_centavos INTEGER NOT NULL CHECK (precio_centavos > 0),
  disponible INTEGER NOT NULL CHECK (disponible IN (0, 1)),
  posicion INTEGER NOT NULL
)`,
  "CREATE INDEX IF NOT EXISTS variante_producto ON variante (producto_id, posicion)",
  "CREATE INDEX IF NOT EXISTS producto_categoria ON producto (lower(categoria))",
  `CREATE VIRTUAL TABLE IF NOT EXISTS producto_fts USING fts5(
  producto_id UNINDEXED, titulo, descripcion, categoria,
  tokenize = 'unicode61 remove_diacritics 2'
)`,
  `CREATE TABLE IF NOT EXISTS importacion (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  en TEXT NOT NULL,
  origen TEXT NOT NULL,
  huella TEXT NOT NULL,
  filas INTEGER NOT NULL,
  productos INTEGER NOT NULL,
  variantes INTEGER NOT NULL,
  errores TEXT NOT NULL CHECK (json_valid(errores))
)`,
];

export function esquemaComoArchivo(): string {
  return `-- GChat: esquema inicial (SQLite / Cloudflare D1). Generado desde src/almacen/esquema.ts.\n${ESQUEMA.map((s) => `${s};`).join("\n\n")}\n`;
}
