/**
 * Acceso a SQLite común para Node (node:sqlite) y Cloudflare D1. Las dos bases son SQLite, así
 * que el SQL es el mismo; solo cambia cómo se ejecuta. Límite de D1: 100 parámetros por
 * sentencia, por eso las inserciones y los IN (...) se parten en trozos.
 */
export type Valor = string | number | null;

export interface Sentencia {
  sql: string;
  params?: Valor[];
}

export interface Db {
  todos<T>(sql: string, params?: Valor[]): Promise<T[]>;
  primero<T>(sql: string, params?: Valor[]): Promise<T | null>;
  /** Ejecuta todas las sentencias en una sola transacción: o entran todas o ninguna. */
  lote(sentencias: Sentencia[]): Promise<void>;
}

export const MAX_PARAMETROS = 100;

export function trozos<T>(lista: T[], tamano: number): T[][] {
  const salida: T[][] = [];
  for (let i = 0; i < lista.length; i += tamano) salida.push(lista.slice(i, i + tamano));
  return salida;
}

/** INSERT de varias filas sin pasar el límite de parámetros. */
export function insercionesMultiples(
  tabla: string,
  columnas: string[],
  filas: Valor[][],
): Sentencia[] {
  const porSentencia = Math.max(1, Math.floor(MAX_PARAMETROS / columnas.length));
  return trozos(filas, porSentencia).map((grupo) => ({
    sql: `INSERT INTO ${tabla} (${columnas.join(", ")}) VALUES ${grupo
      .map(() => `(${columnas.map(() => "?").join(", ")})`)
      .join(", ")}`,
    params: grupo.flat(),
  }));
}
