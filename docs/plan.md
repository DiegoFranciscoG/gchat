# Plan de GChat

Catálogo de pymes que venden por WhatsApp, visible para asistentes de IA (UCP y MCP) y para
buscadores (schema.org), con pedido por enlace de WhatsApp.

## Arquitectura

```
Hoja de Google (publicada como CSV) o archivo CSV
  └─ importador: lector RFC 4180, precios en centavos, variantes por opciones, errores por fila
       └─ SQLite (node:sqlite) o Cloudflare D1: negocio, producto, variante, producto_fts, importacion
            ├─ /.well-known/ucp            perfil UCP (servicios REST y MCP, capacidades de catálogo)
            ├─ POST /ucp/catalog/*         búsqueda, consulta por id y detalle (UCP REST)
            ├─ POST /mcp                   servidor MCP: search_catalog, lookup_catalog, get_product,
            │                              pedido_whatsapp, info_negocio
            ├─ /  y  /p/<handle>           vitrina HTML sin JavaScript + JSON-LD (negocio, producto o servicio, oferta)
            ├─ /llms.txt  /sitemap.xml     para agentes y buscadores
            └─ PUT /admin/*                negocio y catálogo con token
```

Un mismo código (API Fetch estándar) corre en Node 22+ (Docker) y en Cloudflare Workers.

## Semanas

**Semana 1 (hecha):** importador, base, búsqueda, UCP REST, MCP, vitrina, CLI, Docker, CI, Worker.

**Semana 2:**

- Panel simple para el negocio: subir CSV y ver errores por fila (sin escribir JSON).
- Validar el perfil y las respuestas contra los esquemas JSON oficiales de UCP.
- Prueba con agentes reales: conectar el servidor MCP a un asistente de escritorio y grabar la demo.
- Límite de peticiones por IP en el Worker.

**Semana 3:**

- Hecho: primer negocio real publicado, Aldaba Software (servicios y precios en `tienda/`, con el formato de su hoja).
- Varios negocios por instancia (subdominio por negocio) para que Aldaba lo ofrezca como servicio.
- Métricas: cuántas veces un agente consultó el catálogo y cuántos enlaces de pedido se generaron.

## Decisiones tomadas

- Nombre: GChat.
- Sin checkout ni cobro: el pedido se cierra en WhatsApp, como ya venden estas pymes.
- Cero dependencias de framework: solo Zod en ejecución.
- Todo en planes gratuitos (Cloudflare Workers + D1, GitHub Actions). Nada se paga.
