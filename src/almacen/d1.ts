import type { Db, Sentencia, Valor } from "./db.js";

/** Lo mínimo de la API de D1 que usa GChat (evita depender de los tipos completos de Workers). */
export interface D1Like {
  prepare(sql: string): D1Stmt;
  batch(sentencias: D1Stmt[]): Promise<unknown>;
}
export interface D1Stmt {
  bind(...valores: Valor[]): D1Stmt;
  all<T>(): Promise<{ results: T[] }>;
  first<T>(): Promise<T | null>;
}

export class DbD1 implements Db {
  constructor(private readonly d1: D1Like) {}

  async todos<T>(sql: string, params: Valor[] = []): Promise<T[]> {
    return (
      await this.d1
        .prepare(sql)
        .bind(...params)
        .all<T>()
    ).results;
  }

  async primero<T>(sql: string, params: Valor[] = []): Promise<T | null> {
    return this.d1
      .prepare(sql)
      .bind(...params)
      .first<T>();
  }

  async lote(sentencias: Sentencia[]): Promise<void> {
    // D1 ejecuta un batch como una transacción implícita.
    await this.d1.batch(sentencias.map((s) => this.d1.prepare(s.sql).bind(...(s.params ?? []))));
  }
}
