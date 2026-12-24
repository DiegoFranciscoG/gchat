# Investigación: pymes que venden por WhatsApp y agentes de compra

Fecha de la investigación: 20 de diciembre de 2026. Cada dato lleva su fuente y fecha. Los datos de
proveedores (empresas que venden herramientas) se marcan como tales.

## 1. El problema

- **En Ecuador se compra por WhatsApp.** En la encuesta del Observatorio de Comercio Electrónico de la
  UEES (1.225 personas), el 49 % dijo que hace transacciones digitales por WhatsApp, por delante de
  las apps (44 %) y de las webs de marca (35 %) (Primicias, 23 jun 2020). Es un dato de 2020; no se
  encontró una encuesta independiente más reciente para Ecuador.
- **Casi todos están conectados.** Ecuador tenía 15,4 millones de usuarios de internet, 83,9 % de la
  población, en octubre de 2025 (DataReportal, _Digital 2026: Ecuador_, 8 nov 2025).
- **Dato de proveedor, sin fuente primaria:** un vendedor de herramientas de WhatsApp estima que el
  68 % de los negocios de Ecuador vende activamente por WhatsApp (Aurora Inbox, mar 2026). Se usa
  solo como referencia; la misma página tiene cifras que no cuadran entre sí.
- **El catálogo vive en el chat.** El catálogo de WhatsApp Business no es una página que un buscador
  o un agente de IA pueda leer y comparar. Una pyme sin tienda en línea es invisible para los
  asistentes que hoy buscan productos por la persona.

## 2. Los agentes de compra ya tienen protocolos

| Protocolo                         | Quién lo impulsa                                                                                              | Estado (fuente)                                                                                                                                                     |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UCP (Universal Commerce Protocol) | Google, Shopify, Etsy, Wayfair, Target, Walmart; más de 20 adherentes (Adyen, Amex, Mastercard, Stripe, Visa) | Pago en Search y Gemini para comercios elegibles de EE. UU.; alta directa ("self-serve") solo para Shopify desde el 17 jun 2026 (Digital Applied, act. 22 sep 2026) |
| ACP (Agentic Commerce Protocol)   | OpenAI y Stripe                                                                                               | Instant Checkout cerró en marzo de 2026 con casi cero ventas; la especificación sigue para apps dentro de ChatGPT (Digital Applied)                                 |
| AP2 (Agent Payments Protocol)     | Google, más de 60 socios                                                                                      | Donado a la FIDO Alliance el 28 abr 2026 (Digital Applied)                                                                                                          |

- La recomendación común para cualquier tamaño de comercio es **hacer el catálogo legible para
  agentes**: datos de producto estructurados y un perfil publicado (Digital Applied).
- Para WooCommerce ya hay varios plugins de UCP en el directorio de WordPress (wordpress.org,
  consultado el 20 dic 2026). **No se encontró nada para quien vende solo por WhatsApp**, que es
  justamente la pyme típica de Ecuador.

## 3. Dónde está invirtiendo el mercado

- Capital de riesgo global: USD 170,9 mil millones en 8.341 rondas en el tercer trimestre de 2026, con
  la IA como tema dominante (KPMG, _Venture Pulse Q3 2026_).
- Agentes de IA: las rondas se concentran en las capas alrededor de los agentes (infraestructura,
  control) y en agentes verticales con clientes reales; la tesis es que los agentes reemplazan parte del
  software por suscripción (The Agent Report, 9 sep 2026).
- Latinoamérica: USD 1,3 mil millones en el tercer trimestre de 2026, 26 % más que un año antes; el
  interés se concentra en negocios nativos de IA e infraestructura financiera (Crunchbase News, 19 oct 2026).

## 4. Especificaciones que sigue GChat

- **UCP 2026-08-25, catálogo.** Capacidades `dev.ucp.shopping.catalog.search` y
  `dev.ucp.shopping.catalog.lookup`; REST en `POST /catalog/search`, `/catalog/lookup` y
  `/catalog/product` con cabeceras `UCP-Agent` (diccionario RFC 8941 con `profile="…"`) y `Request-Id`;
  enlace MCP con las herramientas `search_catalog`, `lookup_catalog` y `get_product` y los argumentos
  dentro de `catalog` (ucp.dev, páginas de catálogo REST y MCP).
  - Precios: objeto `{ amount, currency }` con `amount` entero; el filtro de precio va en unidades
    menores ISO 4217 y los ejemplos usan `12000` para USD 120 (ucp.dev, búsqueda de catálogo).
  - Paginación por cursor opaco con límite por defecto de 10; lotes demasiado grandes responden
    `-32602`; los ids que no existen se informan en `messages` con código `not_found` (ucp.dev, MCP).
  - Perfil en `/.well-known/ucp` con `version`, `services`, `capabilities` y `payment_handlers`
    obligatorio aunque esté vacío (ucp.dev, overview 2026-04-08).
- **MCP (Model Context Protocol).** Era moderna 2026-07-28 (sin sesión, versión en `_meta`) y era
  anterior con `initialize` (2025-11-25 y previas). Misma implementación ya probada en el proyecto
  MEMORIA de este portafolio.
- **schema.org para buscadores.** Para fichas de producto, Google pide `name`, `image` y un `Offer` con
  `price` mayor que cero y `priceCurrency` ISO 4217; `availability` es recomendado (Google Search
  Central, _Merchant listing structured data_).
- **WhatsApp "click to chat".** Formato `https://wa.me/<número>?text=<mensaje codificado>`, número
  internacional completo, sin ceros iniciales, paréntesis, guiones ni "+" (WhatsApp, centro de ayuda).
- **llms.txt.** Resumen en Markdown en `/llms.txt` para agentes que leen sitios (propuesta llmstxt.org).
- **Cloudflare D1.** Máximo 100 parámetros por consulta, sentencias de hasta 100 KB y bases de hasta
  500 MB en el plan gratuito (Cloudflare Docs, _D1 limits_).

- **Precios de partida y mensuales.** El esquema de catálogo de UCP pide `price` y `price_range` exactos
  y no define "desde", estimados ni cobros periódicos; sí define avisos con `presentation: "disclosure"`,
  que quien muestre el producto debe enseñar junto a lo que señala `path` (ucp.dev, catálogo,
  consultado el 24 dic 2026). GChat usa ese aviso y repite el dato en su extensión.
  - En schema.org, `PriceSpecification.minPrice` es el valor mínimo y `UnitPriceSpecification` lleva la
    unidad de cobro (`MON` y `ANN`, códigos UN/CEFACT).

## 5. Supuestos y lo que no se pudo verificar

- **Pago fuera del protocolo.** GChat publica `payment_handlers: {}` y no implementa checkout: el
  pedido se cierra en WhatsApp, como ya venden estas pymes. Es una decisión, no un hueco del estándar.
- **Campos inferidos de ejemplos.** La forma de `seller` (`{ name }`), las opciones de variante
  (`{ name, label }`) y `categories` (`{ value, taxonomy }`) salen de los ejemplos de ucp.dev, que no
  publica un esquema completo del producto en esas páginas. Se usa `taxonomy: "merchant"` para las
  categorías propias del negocio.
- **Extensión propia.** El enlace de pedido va en `metadata["io.github.diegofranciscog.gchat"]`; la
  especificación pide nombres con dominio inverso para extensiones de terceros.
- **Rutas del perfil.** Las URLs `spec` de cada servicio siguen el patrón de las páginas 2026-08-25.
  Falta validar el perfil con una herramienta oficial de conformidad de UCP.
- **FTS5 en D1.** La página de límites de D1 no lo menciona; se probó en D1 local (wrangler dev) y en
  la base D1 de producción (20 dic 2026): `MATCH '"cafe"*'` encuentra "Café" con BM25.
- **Datos de la tienda publicada.** Los once precios los confirmó Aldaba Software el 24 dic 2026. Las
  descripciones de menú digital, membresías y limpieza de datos se redactaron a partir del nombre del
  servicio, porque su web no los detalla.

## Fuentes

- Primicias, "WhatsApp, aplicaciones y tarjetas de crédito lideran ola de compras en línea", 23 jun 2020.
- DataReportal, _Digital 2026: Ecuador_, 8 nov 2025.
- Aurora Inbox, "Estadísticas de ecommerce por WhatsApp en Latinoamérica 2026", 4 mar 2026 (proveedor).
- Digital Applied, "Agentic Commerce Standards: UCP vs ACP vs AP2 in 2026", 20 jun 2026, act. 22 sep 2026.
- wordpress.org, plugins "UCP/ACP Agent for WooCommerce" y "UCP Adapter For WooCommerce", consultados el 20 dic 2026.
- KPMG Private Enterprise, _Venture Pulse Q3 2026_.
- The Agent Report, "AI Agent Funding Q3 2026: 20 Rounds, $1.32B", 9 sep 2026.
- Crunchbase News, "LatAm Startup Funding Jumps 26% In Q3", 19 oct 2026.
- ucp.dev: especificación 2026-08-25 (catálogo REST), 2026-04-08 (overview, búsqueda y enlace MCP).
- ucp.dev, _Catalog Capability_ (esquemas de producto, variante y mensajes), consultado el 24 dic 2026.
- schema.org, _PriceSpecification_ y _UnitPriceSpecification_.
- Google Search Central, _Merchant listing (Product, Offer) structured data_.
- WhatsApp, centro de ayuda, "How to use click to chat".
- Cloudflare Docs, _D1 limits_.
