/** Validación de las entradas del catálogo UCP (2026-08-25). Se aceptan campos de extensiones. */
import { z } from "zod";

export const MAX_IDS = 50;
export const LIMITE_POR_DEFECTO = 10;
export const LIMITE_MAXIMO = 50;

const precio = z.int().min(0).max(100_000_000);

const comun = {
  context: z.looseObject({ currency: z.string().length(3).optional() }).optional(),
  signals: z.record(z.string(), z.unknown()).optional(),
  attribution: z.record(z.string(), z.unknown()).optional(),
};

export const entradaBusqueda = z
  .looseObject({
    query: z.string().max(200).optional(),
    filters: z
      .looseObject({
        categories: z.array(z.string().max(60)).max(20).optional(),
        price: z.looseObject({ min: precio.optional(), max: precio.optional() }).optional(),
      })
      .optional(),
    pagination: z
      .looseObject({ cursor: z.string().max(100).optional(), limit: z.int().min(1).optional() })
      .optional(),
    ...comun,
  })
  .refine((e) => (e.query?.trim() ?? "") !== "" || e.filters !== undefined, {
    message: "se necesita query o filters",
  });

export const entradaConsulta = z.looseObject({
  ids: z.array(z.string().min(1).max(64)).min(1),
  filters: z.unknown().optional(),
  ...comun,
});

export const entradaProducto = z.looseObject({
  id: z.string().min(1).max(64),
  selected: z
    .array(z.looseObject({ name: z.string().max(40), label: z.string().max(60) }))
    .max(10)
    .optional(),
  preferences: z.array(z.string().max(40)).max(10).optional(),
  ...comun,
});

export type EntradaBusqueda = z.infer<typeof entradaBusqueda>;
export type EntradaConsulta = z.infer<typeof entradaConsulta>;
export type EntradaProducto = z.infer<typeof entradaProducto>;

export function describirError(error: z.ZodError): string {
  return error.issues
    .slice(0, 5)
    .map((i) => `${i.path.join(".") || "(raíz)"}: ${i.message}`)
    .join("; ");
}
