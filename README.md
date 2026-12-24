# GChat

Hace que el catálogo de una pyme que vende por WhatsApp aparezca cuando alguien le pide a un
asistente de IA (ChatGPT, Gemini u otro) que le busque un producto. La pyme sigue usando su hoja de
cálculo; GChat la convierte en un catálogo que los agentes consultan con **UCP** y **MCP**, en una
vitrina web con datos para buscadores, y en un enlace de **WhatsApp** con el pedido ya escrito.

[![CI](https://github.com/DiegoFranciscoG/gchat/actions/workflows/ci.yml/badge.svg)](https://github.com/DiegoFranciscoG/gchat/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6)
![Node](https://img.shields.io/badge/Node-22%20%7C%2024-5FA04E)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20D1-F38020)
![UCP](https://img.shields.io/badge/UCP-2026--08--25-1f6f5c)
![MCP](https://img.shields.io/badge/MCP-2026--07--28-1f6f5c)
![Licencia](https://img.shields.io/badge/licencia-MIT-blue)

**Estado:** semana 1 de 3 (núcleo completo: importador, búsqueda, UCP, MCP, vitrina, Docker y
Worker). **Demo en vivo:** [gchat.diegofranciscog.workers.dev](https://gchat.diegofranciscog.workers.dev)
(los servicios y precios de Aldaba Software, mi equipo de desarrollo en Cuenca; [perfil UCP](https://gchat.diegofranciscog.workers.dev/.well-known/ucp) y
servidor MCP en `/mcp`).

![Portada de Aldaba Software en GChat: puerta azul con una aldaba de latón y el lema Que tus clientes toquen tu puerta](docs/img/vitrina-inicio.jpg)

![Un agente busca una página web por MCP y arma el pedido con mantenimiento: GChat separa el pago único del mensual y devuelve el enlace de WhatsApp](docs/img/mcp.png)

## Problema que resuelve

- En Ecuador se compra por WhatsApp: el 49 % de los encuestados por la UEES hace transacciones
  digitales por ese canal, más que por apps o webs de marca (Primicias, 2020).
- Los asistentes de IA ya compran por la gente y tienen protocolos para leer catálogos: UCP lo
  impulsan Google, Shopify, Walmart, Target, Visa y Mastercard (Digital Applied, sep 2026).
- Pero el alta directa en UCP existe solo para Shopify, y para WooCommerce ya hay plugins. **Quien
  vende solo por WhatsApp, que es la pyme típica, queda invisible para esos agentes.**

GChat no pide cambiar de canal: la pyme llena una hoja y sigue cerrando ventas por WhatsApp.
Detalle y fuentes en [docs/investigacion.md](docs/investigacion.md).

## Funcionalidades

**Hechas (semana 1)**

- **Importa la hoja como la escribe una pyme:** CSV de Google Sheets o Excel (coma o punto y coma),
  cabeceras en español, precios como `$12,50` o `1.250,00`, filas con el mismo nombre como variantes
  (talla, sabor, tamaño o `opcion:<Nombre>`). Las filas con error no se importan y se informan con su
  número; si no queda ningún producto válido, el catálogo anterior no se toca.
- **Precios de partida y mensuales:** en la misma celda se escribe `desde $240` o `desde $20 al mes`.
  Ese "desde" llega entero a la vitrina, al mensaje de WhatsApp, a UCP, a MCP y a los datos para
  buscadores, para que nadie lo lea como precio final.
- **Catálogo UCP 2026-08-25:** perfil en `/.well-known/ucp` y API REST de búsqueda, consulta por id y
  detalle, con precios en centavos, paginación por cursor y mensajes `not_found`. UCP no tiene un
  campo para "desde": GChat manda un aviso `disclosure` que apunta al precio de cada producto.
- **Servidor MCP por HTTP:** las herramientas del enlace MCP de UCP (`search_catalog`,
  `lookup_catalog`, `get_product`) y dos propias: `pedido_whatsapp` (pago único y cobros
  mensuales por separado + enlace `wa.me` con el mensaje) e `info_negocio`. Soporta MCP 2026-07-28 y 2025-11-25.
- **Búsqueda en español:** FTS5 con BM25, sin tildes ("pagina" encuentra "Página"), prefijos,
  plural simple y sin palabras vacías ("necesito una página web para mi negocio"); si nada tiene todas las palabras, devuelve lo que tenga alguna.
- **Opciones como las piensa un agente:** `get_product` dice qué combinaciones existen y cuáles están
  disponibles, y si no hay una variante exacta suelta primero la opción menos importante.
- **Dos vitrinas sin JavaScript:** `"tipo": "servicios"` es una lista de precios sin fotos de relleno,
  y su ficha muestra el mensaje exacto que se abrirá en WhatsApp; `"tipo": "tienda"` es para productos
  con foto, opciones y agotados. JSON-LD `ProfessionalService` y `Service`, o `Store` y `Product`,
  además de `llms.txt`, `sitemap.xml` y `robots.txt`.
- **Dos formas de correr el mismo código:** Node 22+ con SQLite (Docker) y Cloudflare Workers con D1,
  con una tarea programada que lee la hoja cada 6 horas. La vitrina muestra la fecha de los precios.

**Próximas:** panel para subir la hoja sin usar la terminal, validación contra los esquemas oficiales
de UCP y varios negocios por instancia.

<p>
  <img src="docs/img/vitrina-catalogo.jpg" width="49%" alt="Lista de precios de Aldaba Software por grupos: que te encuentren, que te escriban, que vuelvan">
  <img src="docs/img/vitrina-producto.jpg" width="49%" alt="Ficha de un servicio con su precio de partida y el mensaje que se abrirá en WhatsApp">
</p>
<p><img src="docs/img/vitrina-movil.jpg" width="300" alt="Portada en el celular"></p>

## Arquitectura

```mermaid
flowchart LR
    hoja[Hoja de Google<br/>o CSV] -->|importar / sincronizar| imp[Importador<br/>CSV, precios, variantes]
    imp --> db[(SQLite o D1<br/>producto, variante,<br/>producto_fts)]
    db --> ucp[UCP REST<br/>/ucp/catalog/*]
    db --> mcp[MCP<br/>/mcp]
    db --> web[Vitrina HTML<br/>+ JSON-LD]
    perfil[/.well-known/ucp/] -.anuncia.-> ucp
    perfil -.anuncia.-> mcp
    agente((Agente de IA)) --> perfil
    agente --> ucp
    agente --> mcp
    buscador((Buscador)) --> web
    mcp -->|pedido_whatsapp| wa[wa.me con<br/>el pedido escrito]
    web -->|Pedir por WhatsApp| wa
    wa --> negocio((Negocio))
```

El núcleo usa solo la API Fetch estándar (`Request` → `Response`), por eso el mismo `crearApp` corre
en `src/node.ts` (servidor HTTP de Node) y en `src/worker.ts` (Cloudflare). La base se abstrae en una
interfaz de tres métodos con un adaptador para `node:sqlite` y otro para D1.

![Perfil UCP y búsqueda por categoría y precio con la API REST](docs/img/ucp.png)

## Stack y por qué

| Pieza                                  | Por qué                                                                                                 |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| TypeScript 7 estricto                  | `noUncheckedIndexedAccess` y tipos en todo el flujo de precios e ids; compilador nativo y rápido.       |
| API Fetch sin framework                | El mismo código en Node y en Workers; una sola dependencia en ejecución (Zod).                          |
| Zod 4                                  | Valida lo que mandan los agentes y el archivo del negocio, aceptando campos de extensiones UCP.         |
| SQLite (`node:sqlite`) y Cloudflare D1 | Es el mismo motor: un esquema, dos entornos; D1 corre gratis en el borde.                               |
| FTS5 + BM25                            | Búsqueda con relevancia y sin tildes sin montar Elasticsearch para un catálogo de cientos de productos. |
| UCP 2026-08-25                         | El protocolo que respaldan Google, Shopify y las redes de tarjetas para que los agentes lean catálogos. |
| MCP                                    | Lo usan los asistentes de escritorio y de código para llamar herramientas externas.                     |
| schema.org JSON-LD                     | Lo que leen los buscadores para mostrar precio y disponibilidad.                                        |
| Vitest 5 + Biome                       | Pruebas rápidas con cobertura mínima en CI; lint y formato con una sola herramienta.                    |
| Docker distroless                      | Imagen sin shell ni gestor de paquetes: menos superficie y 0 vulnerabilidades altas en Trivy.           |

## Modelo de datos

Cinco tablas: `negocio` (una fila), `producto`, `variante` (una por fila de la hoja, con su precio),
`producto_fts` (índice FTS5) e `importacion` (bitácora). Los ids son una huella del nombre, así que
**no cambian entre importaciones** y un agente puede guardarlos. Detalle, reglas y formato de la hoja
en [docs/modelo-datos.md](docs/modelo-datos.md).

## Ejecutar en local

### Con Docker

```bash
docker compose up --build -d                      # vitrina, UCP y MCP en http://localhost:8787
docker compose --profile demo run --rm semilla    # carga la tienda de tienda/
```

Abre http://localhost:8787 para la vitrina y http://localhost:8787/llms.txt para ver lo que leen
los agentes.

### Sin Docker (Node 22.13 o superior)

```bash
npm ci
npm run vista-previa    # compila, carga la tienda de tienda/ y abre http://localhost:8787
```

### CLI

![Importar los once servicios de Aldaba y buscar con las palabras de un cliente](docs/img/cli.png)

```bash
npm run gchat -- negocio tienda/negocio.json       # datos del negocio
npm run gchat -- importar tienda/catalogo.csv      # reemplaza el catálogo
npm run gchat -- sincronizar "https://docs.google.com/spreadsheets/d/e/<id>/pub?output=csv"
npm run gchat -- buscar "pagina web"               # prueba la búsqueda
npm run gchat -- esquema                           # SQL para D1
```

### Conectar un asistente por MCP

Cualquier cliente MCP que hable HTTP (transporte "Streamable HTTP", respuestas JSON) se conecta a
`http://localhost:8787/mcp`. Prueba rápida sin cliente:

```bash
curl -s -X POST http://localhost:8787/mcp \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"search_catalog","arguments":{"catalog":{"query":"chatbot"}}}}'
```

### En Cloudflare a mano (plan gratuito)

Funciona con cualquier cuenta: el script busca o crea la base D1 `gchat` en la cuenta con la que
iniciaste sesión, aplica las migraciones, despliega, guarda el token de administración como secreto
(y en tu `.env`, sin imprimirlo), carga la tienda de `tienda/` y corre la prueba en vivo.
No cambia archivos versionados: el id de la base va en `wrangler.local.jsonc`, que git ignora.

```bash
npm ci
npx wrangler login              # abre el navegador para autorizar tu cuenta de Cloudflare
node herramientas/desplegar.mjs # publica en https://gchat.<tu-subdominio>.workers.dev y lo prueba
```

### La hoja que actualiza los precios

1. En Google Sheets crea una hoja vacía y usa *Archivo > Importar > Subir* con
   [`tienda/catalogo.csv`](tienda/catalogo.csv).
2. *Archivo > Compartir > Publicar en la web*, elige esa hoja y el formato *Valores separados por
   comas (.csv)*, y copia el enlace.
3. Pega el enlace en `GCHAT_HOJA_CSV`, dentro de `wrangler.jsonc`, y corre
   `node herramientas/desplegar.mjs`: la importa en ese momento y muestra las filas con error.

Desde ahí manda la hoja: el Worker la lee cada 6 horas y lo que cambies ahí cambia en la vitrina, en UCP
y en MCP. Los datos del negocio (horario, WhatsApp, lema) siguen en `tienda/negocio.json`. Las fotos
propias van en `publico/medios/` y se citan como `/medios/archivo.webp`.

## Variables de entorno

| Variable             | Por defecto             | Para qué                                                                                |
| -------------------- | ----------------------- | --------------------------------------------------------------------------------------- |
| `GCHAT_URL_BASE`     | `http://localhost:8787` | URL pública; se usa en enlaces y en el perfil UCP. Debe ser `https` salvo en localhost. |
| `GCHAT_TOKEN_ADMIN`  | vacío                   | Token de `/admin` (mínimo 32 caracteres). Vacío = administración apagada.               |
| `GCHAT_ORIGENES_MCP` | vacío                   | Orígenes de navegador aceptados en `/mcp`, separados por coma.                          |
| `GCHAT_DB`           | `./datos/gchat.db`      | Archivo SQLite (solo Node).                                                             |
| `GCHAT_HOJA_CSV`     | vacío                   | Hoja publicada como CSV. El Worker la lee cada 6 h; en Node, con `/admin/sincronizar`.  |
| `GCHAT_PUBLICO`      | `./publico`             | Carpeta de fotos y fuentes (solo Node; en Cloudflare son *assets*).                     |
| `PORT`, `HOST`       | `8787`, `127.0.0.1`     | Servidor de Node (en Docker, `0.0.0.0`).                                                |

Copia `.env.example` como `.env` para usar en local. Nunca subas `.env`.

## API

| Método y ruta                                  | Para qué                                                                              |
| ---------------------------------------------- | ------------------------------------------------------------------------------------- |
| `GET /.well-known/ucp`                         | Perfil UCP: servicios REST y MCP, capacidades de catálogo.                            |
| `POST /ucp/catalog/search`                     | Búsqueda por texto, categorías y precio (centavos), con cursor. Requiere `UCP-Agent`. |
| `POST /ucp/catalog/lookup`                     | Productos por id de producto o de variante (máx. 50).                                 |
| `POST /ucp/catalog/product`                    | Detalle con opciones `exists` / `available` según `selected`.                         |
| `POST /mcp`                                    | JSON-RPC 2.0 de MCP (una solicitud por petición).                                     |
| `GET /`, `GET /p/<handle>`                     | Vitrina HTML con JSON-LD. `/?q=` busca.                                               |
| `GET /llms.txt`, `/sitemap.xml`, `/robots.txt` | Para agentes y buscadores.                                                            |
| `PUT /admin/negocio`                           | JSON del negocio. `Authorization: Bearer <token>`.                                    |
| `PUT /admin/catalogo`                          | CSV del catálogo (máx. 2 MB). Devuelve errores por fila.                              |
| `POST /admin/sincronizar`                      | Lee la hoja en este momento. 409 si no hay hoja configurada.                          |
| `GET /admin/estado`                            | Negocio, última importación y si hay hoja configurada.                                |
| `GET /salud`                                   | Para el healthcheck de Docker.                                                        |

Ejemplo de búsqueda UCP:

```bash
curl -s -X POST http://localhost:8787/ucp/catalog/search \
  -H 'UCP-Agent: profile="https://agente.example/.well-known/ucp"' \
  -d '{"catalog":{"query":"sistema","filters":{"price":{"max":30000}},"pagination":{"limit":5}}}'
```

## Tests y cobertura

```bash
npm test          # 135 pruebas
npm run cobertura # mínimo exigido en CI: 90 % de líneas y 85 % de ramas
```

Cobertura actual: **99,1 % de líneas, 88,9 % de ramas**. Las pruebas cubren, entre otras cosas:

- La tienda publicada: los once servicios con su precio, sin filas con error, y cada pedido al
  WhatsApp correcto.
- Precios en todos los formatos que usa una pyme, "desde" y al mes, y rechazo de los ambiguos (`1.2.3`).
- Que un pago mensual nunca se sume al pago único, en WhatsApp y en MCP.
- Una base de la versión anterior se actualiza sin perder el catálogo.
- CSV con comillas, saltos de línea dentro de un campo, BOM y punto y coma.
- Filas con errores que no detienen la importación; ids estables entre importaciones.
- Búsqueda sin tildes, plurales, caída a OR, filtros, paginación y transacción que se revierte.
- Adaptador de D1 probado sobre SQLite y partición por el límite de 100 parámetros.
- Conformidad de UCP: precios como `{amount, currency}`, cursor, `not_found`, `-32602` en lotes grandes.
- MCP en las dos eras del protocolo, notificaciones, errores y pedidos con variantes agotadas.
- XSS en la vitrina y en el JSON-LD, origen no permitido en `/mcp`, token de administración y 500 sin
  detalles internos.

Además hay una **prueba de punta a punta** (`herramientas/prueba_en_vivo.sh`) que usa el cliente
MCP oficial: en CI corre contra el contenedor de Docker Compose y, después de cada despliegue, contra
la URL pública. También pasó contra el Worker en `wrangler dev` con D1 local (búsqueda FTS5 incluida).
La imagen corre con usuario 10001 y Trivy no encuentra vulnerabilidades altas ni críticas.

## Despliegue automático con GitHub Actions

Cada push a `main` que pasa el CI dispara `.github/workflows/desplegar.yml`:

1. Crea la base D1 `gchat` la primera vez y aplica las migraciones.
2. Despliega el Worker en `https://gchat.<tu-cuenta>.workers.dev` y guarda el token de administración.
3. Carga la tienda de `tienda/`; si ya hay una hoja conectada, sincroniza la hoja y no toca lo demás.
4. **Prueba la URL pública de punta a punta** con `herramientas/prueba_en_vivo.sh`: vitrina, perfil
   UCP, búsqueda UCP por REST y MCP con el cliente oficial del protocolo (el mismo SDK que usan los
   asistentes). Si algo falla, el despliegue queda en rojo.

Para activarlo (una sola vez, todo gratis):

1. Crea una cuenta en Cloudflare y entra una vez a *Workers & Pages* para que se cree tu subdominio
   `workers.dev`.
2. En *My Profile > API Tokens* crea un token con la plantilla "Edit Cloudflare Workers" y agrega el
   permiso *Account > D1 > Edit*.
3. En GitHub, *Settings > Secrets and variables > Actions*, crea tres secretos:
   `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` (está en la portada de tu cuenta de Cloudflare) y
   `GCHAT_TOKEN_ADMIN` (genera uno con
   `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`).
4. *Actions > Desplegar en Cloudflare > Run workflow*, o haz un push a `main`.

Sin los secretos el flujo termina sin desplegar y sin marcar error. También puedes correr la prueba en
vivo contra tu Docker local: `bash herramientas/prueba_en_vivo.sh http://localhost:8787`.

## Seguridad aplicada

- Vitrina sin JavaScript, escape de todo texto del negocio y `Content-Security-Policy: default-src 'none'`
  (solo estilos, fuentes e imágenes propias o https; sin estilos en línea ni CDN de código).
- Limpieza de caracteres invisibles que se usan para esconder instrucciones a los modelos.
- Herramientas MCP de solo lectura: ninguna envía mensajes, cobra ni modifica el catálogo.
- `/admin` apagado sin token; comparación en tiempo constante; protección contra DNS rebinding en `/mcp`.
- Límites de tamaño en cada entrada y descarga de la hoja con tope real de 2 MB.
- Sin datos de compradores: el pedido es un enlace que la persona envía desde su WhatsApp.
- gitleaks, Trivy y Dependabot en CI. Detalle en [SECURITY.md](SECURITY.md).

## Decisiones técnicas

- **Sin checkout.** El perfil UCP declara `payment_handlers` vacío y el pedido se cierra en WhatsApp:
  así venden hoy estas pymes y no hace falta pasarela de pago.
- **Sin framework web.** Un enrutador propio sobre la API Fetch evita atarse a un runtime.
- **Un negocio por despliegue.** El perfil UCP es por dominio; para varios negocios se despliegan
  varias instancias (varios negocios por instancia está en el roadmap).
- **La hoja manda.** Cada importación reemplaza todo en una transacción, porque la pyme corrige en
  la hoja y no en un panel.
- **Precios en centavos enteros.** Evitan errores de coma flotante y es lo que pide UCP.
- **El "desde" nunca se pierde.** Un `24000` sin contexto es un precio final para un agente. Por eso
  va como aviso estándar de UCP, como `minPrice` en JSON-LD y escrito en el mensaje de WhatsApp.
- **Fuentes y fotos del mismo origen.** El diseño se ve igual en todos los equipos sin depender de un
  CDN y la CSP sigue cerrada.
- **La puerta es un dibujo 3D.** La portada y el logo salen de `arte/puerta.py` (Blender): es la
  aldaba del logo, en latón, sobre madera pintada. No es una foto ni un trabajo hecho para un cliente.

## Roadmap

- [x] Semana 1: importador, búsqueda, UCP REST, MCP, vitrina, CLI, Docker, Worker y CI.
- [ ] Semana 2: panel para subir la hoja, validación con esquemas oficiales de UCP, demo con un
      asistente real, límite de peticiones.
- [x] Primer negocio real: Aldaba Software, con sus servicios y precios.
- [ ] Semana 3: varios negocios por instancia, métricas de consultas de agentes.

## Fuentes de datos y licencias

- Código: MIT ([LICENSE](LICENSE)).
- Fuentes Young Serif, Bricolage Grotesque y Plus Jakarta Sans: SIL Open Font License 1.1
  ([assets/fuentes](assets/fuentes)).
- Servicios, precios (confirmados el 24 de diciembre de 2026), lema y contacto: Aldaba Software. Las
  descripciones salen de [su web](https://aldaba-software.netlify.app/) y de su tríptico.
- La puerta y la aldaba: dibujo propio en 3D, con el código en [arte/puerta.py](arte/puerta.py).
- `test/datos/` tiene un negocio inventado. Solo lo usan las pruebas automáticas.
- Especificaciones: UCP (ucp.dev), Model Context Protocol, schema.org y WhatsApp "click to chat".
  Fuentes completas en [docs/investigacion.md](docs/investigacion.md).

## Autor

**Diego Francisco Granda Zhingre** · [GitHub](https://github.com/DiegoFranciscoG) · [LinkedIn](https://www.linkedin.com/in/diego-francisco-g-61b793254/)
