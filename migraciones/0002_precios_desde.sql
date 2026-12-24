-- GChat: precios de partida ("desde") y cobro por periodo. Generado desde src/almacen/esquema.ts.
ALTER TABLE variante ADD COLUMN precio_desde INTEGER NOT NULL DEFAULT 0 CHECK (precio_desde IN (0, 1));
ALTER TABLE variante ADD COLUMN periodo TEXT CHECK (periodo IN ('mes', 'ano'));
