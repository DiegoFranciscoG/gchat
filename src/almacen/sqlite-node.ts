import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { Db, Sentencia, Valor } from "./db.js";

export class DbNode implements Db {
  readonly sqlite: DatabaseSync;

  constructor(ruta: string) {
    this.sqlite = new DatabaseSync(ruta);
    this.sqlite.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
    if (ruta !== ":memory:") this.sqlite.exec("PRAGMA journal_mode = WAL;");
  }

  async todos<T>(sql: string, params: Valor[] = []): Promise<T[]> {
    return this.sqlite.prepare(sql).all(...(params as SQLInputValue[])) as T[];
  }

  async primero<T>(sql: string, params: Valor[] = []): Promise<T | null> {
    return (this.sqlite.prepare(sql).get(...(params as SQLInputValue[])) as T | undefined) ?? null;
  }

  async lote(sentencias: Sentencia[]): Promise<void> {
    this.sqlite.exec("BEGIN IMMEDIATE");
    try {
      for (const s of sentencias)
        this.sqlite.prepare(s.sql).run(...((s.params ?? []) as SQLInputValue[]));
      this.sqlite.exec("COMMIT");
    } catch (e) {
      this.sqlite.exec("ROLLBACK");
      throw e;
    }
  }

  cerrar(): void {
    this.sqlite.close();
  }
}
