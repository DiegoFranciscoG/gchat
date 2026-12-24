# Política de seguridad

## Reportar una vulnerabilidad

No abras un issue público. Escríbeme por GitHub (perfil DiegoFranciscoG) con los pasos para
reproducir el problema. Respondo en un máximo de 7 días.

## Modelo de amenazas

GChat publica el catálogo de una pyme para personas, buscadores y agentes de IA. Protege contra:

- **Inyección en la vitrina (XSS):** todo texto del negocio pasa por escape HTML; el JSON-LD escapa
  `<`, `>` y `&`; la página no tiene JavaScript y envía `Content-Security-Policy: default-src 'none'`.
- **Instrucciones escondidas para agentes:** el importador quita caracteres de control y marcas
  invisibles de dirección (U+200B a U+200F, U+202A a U+202E, U+2066 a U+2069) y limita el largo de cada
  campo. Las herramientas MCP solo leen: ninguna envía mensajes, cobra ni modifica datos.
- **Acceso de administración:** `/admin` está apagado si no hay `GCHAT_TOKEN_ADMIN` (mínimo 32
  caracteres); el token se compara en tiempo constante sobre su SHA-256.
- **DNS rebinding contra `/mcp`:** se rechaza cualquier petición con cabecera `Origin` que no esté en
  `GCHAT_ORIGENES_MCP`.
- **Abuso de recursos:** cuerpos JSON de máximo 64 KB, CSV de 2 MB y 5.000 filas, 50 ids por
  consulta, 50 productos por página, 20 líneas por pedido; la descarga de la hoja solo usa `https`,
  corta a los 15 s y no lee más de 2 MB aunque mienta el `Content-Length`.
- **Inyección SQL:** todas las consultas son parametrizadas; la búsqueda de texto convierte cada
  palabra en un término entre comillas de FTS5, así que el usuario no puede escribir operadores.
- **Hoja equivocada o vacía:** si una importación no deja ningún producto válido, el catálogo actual
  no se toca.
- **Archivos fuera de lugar:** solo se sirve lo que está en `publico/medios` y `publico/fuentes`, con
  nombres sin puntos ni barras; una foto o enlace del negocio que no sea `https` se rechaza.
- **Errores internos:** la respuesta 500 no incluye mensajes ni rutas del servidor.

## Privacidad

GChat no guarda pedidos ni datos de quienes compran. El pedido es un enlace `wa.me` que la persona
abre y envía desde su propio WhatsApp; el pago se acuerda con el negocio.

## Prácticas aplicadas

- Sin secretos en el repositorio: `.env.example`, variables de entorno y `wrangler secret`; gitleaks
  en cada push.
- Imagen Docker distroless (sin shell ni gestor de paquetes), usuario 10001; en Compose, sistema de
  archivos de solo lectura, sin capacidades y `no-new-privileges`; puerto publicado solo en
  `127.0.0.1`. Trivy en CI.
- Dependencias fijadas con `package-lock.json` y Dependabot semanal.
