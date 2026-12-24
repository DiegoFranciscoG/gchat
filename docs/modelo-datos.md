# Modelo de datos

Un solo esquema SQLite para los dos entornos: `node:sqlite` en Docker o local, y Cloudflare D1 en el
borde. El esquema vive en `src/almacen/esquema.ts` y se copia en `migraciones/` para
`wrangler d1 migrations` (una prueba verifica que sean iguales). Al arrancar, GChat agrega las columnas
que falten a una base de una versión anterior, sin tocar sus datos.

Cada despliegue atiende **un negocio**, porque el perfil UCP se publica por dominio
(`/.well-known/ucp`). Para varios negocios se despliegan varias instancias.

## Diagrama

```mermaid
erDiagram
    negocio ||--o{ producto : vende
    producto ||--|{ variante : tiene
    producto ||--|| producto_fts : "se indexa en"
    importacion }o--|| negocio : "registra cargas de"
```

## Tablas

### `negocio`

Una sola fila (`id = 1`). Los datos van como JSON validado con Zod antes de guardarse.

| Campo          | Tipo        | Nota                                                                                                    |
| -------------- | ----------- | ------------------------------------------------------------------------------------------------------- |
| id             | integer PK  | `CHECK (id = 1)`                                                                                        |
| datos          | text (JSON) | nombre, tipo (`tienda` o `servicios`), lema, descripción, WhatsApp normalizado (`593…`), ubicación, zona que atiende, horario, moneda, nota de precios, impuestos incluidos, portada, logo, correo, web, redes |
| actualizado_en | text        | ISO 8601 UTC                                                                                            |

### `producto`

| Campo       | Tipo        | Nota                                                                                                         |
| ----------- | ----------- | ------------------------------------------------------------------------------------------------------------ |
| id          | text PK     | `prod_` + FNV-1a 64 bits del handle: **estable entre importaciones**, para que un agente pueda guardar el id |
| handle      | text unique | slug del nombre o de la columna `id` de la hoja; forma la URL `/p/<handle>`                                  |
| titulo      | text        | máx. 140 caracteres, sin caracteres de control                                                               |
| descripcion | text        | máx. 2.000                                                                                                   |
| categoria   | text null   | sección de la hoja ("Que te encuentren")                                                                     |
| imagen_url  | text null   | solo `https`                                                                                                 |
| posicion    | integer     | orden de la hoja (la vitrina respeta el orden que eligió el negocio)                                         |

### `variante`

Una fila de la hoja = una variante. Un producto sin opciones tiene una sola variante.

| Campo           | Tipo             | Nota                                              |
| --------------- | ---------------- | ------------------------------------------------- |
| id              | text PK          | `var_` + huella de `handle#sku` o de las opciones |
| producto_id     | text FK          | `ON DELETE CASCADE`                               |
| sku             | text unique null |                                                   |
| titulo          | text             | valores de las opciones ("Grande (20 porciones)") |
| opciones        | text (JSON)      | lista ordenada `[["Tamaño","Grande"]]`            |
| precio_centavos | integer          | `> 0`; unidades menores, como UCP                 |
| precio_desde    | integer          | 1 = precio de partida ("desde $240")              |
| periodo         | text null        | `mes` o `ano`; null = pago único                  |
| disponible      | integer          | 0/1; "agotado", "no", "0" → 0                     |
| posicion        | integer          |                                                   |

### `producto_fts` (FTS5)

Índice de texto completo con `unicode61 remove_diacritics 2`: "cafe" encuentra "Café".
Columnas `producto_id` (sin indexar), `titulo`, `descripcion`, `categoria`. Pesos BM25: título 5,
categoría 2, descripción 1. Las palabras de más de tres letras se buscan como prefijo y todas con plural
simple del español ("panes" → `pan`); las vacías ("para", "una") no cuentan. Si ninguna fila tiene todas las palabras, se repite con OR.

### `importacion`

Bitácora de cada carga.

| Campo                       | Tipo        | Nota                                                                           |
| --------------------------- | ----------- | ------------------------------------------------------------------------------ |
| id                          | integer PK  |                                                                                |
| en                          | text        | ISO 8601 UTC                                                                   |
| origen                      | text        | `cli`, `admin` o el host de la hoja                                            |
| huella                      | text        | FNV-1a del CSV: la sincronización programada no reimporta si la hoja no cambió |
| filas, productos, variantes | integer     |                                                                                |
| errores                     | text (JSON) | hasta 200 `{ fila, mensaje }`                                                  |

## Reglas

- **La hoja es la fuente de verdad.** Cada importación reemplaza el catálogo completo en una sola
  transacción (`BEGIN IMMEDIATE` en Node, `batch` en D1).
- **Una hoja rota no borra la vitrina.** Si no queda ningún producto válido, la importación se rechaza
  y el catálogo anterior sigue igual.
- **Límite de D1.** Las inserciones se parten para no pasar 100 parámetros por sentencia y los
  `IN (...)` se consultan por trozos.
- **Sin datos de clientes.** GChat no guarda pedidos, nombres ni teléfonos de quienes compran: el
  pedido es un enlace de WhatsApp que la persona abre y envía. Lo único personal es el WhatsApp del
  negocio, que es público por definición.

## Formato de la hoja

Cabeceras en español, en cualquier orden; separador coma o punto y coma (Excel en español).

| Columna                                                                        | Alias            | Obligatoria                                                   |
| ------------------------------------------------------------------------------ | ---------------- | ------------------------------------------------------------- |
| nombre                                                                         | producto, titulo | sí                                                            |
| precio                                                                         | pvp              | sí (`$12,50`, `1.250,00`, `desde $240`, `desde $20 al mes`)   |
| descripcion                                                                    | detalle          | no                                                            |
| categoria                                                                      | seccion          | no                                                            |
| imagen                                                                         | foto, imagen_url | no (https)                                                    |
| disponible                                                                     | stock, estado    | no (vacío = sí)                                               |
| sku                                                                            | codigo           | no                                                            |
| id                                                                             | handle           | no (agrupa variantes si el nombre se repite en otro producto) |
| talla, color, tamaño, sabor, presentacion, modelo, material, `opcion:<Nombre>` |                  | no: forman las variantes                                      |
