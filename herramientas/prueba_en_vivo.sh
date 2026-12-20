#!/usr/bin/env bash
# Prueba de punta a punta contra una URL desplegada (o local): vitrina, perfil UCP, búsqueda UCP
# por REST y MCP con el cliente oficial. Uso: bash herramientas/prueba_en_vivo.sh https://gchat.example.workers.dev
set -euo pipefail
base="${1:?uso: prueba_en_vivo.sh <url-base>}"
base="${base%/}"

echo "1) salud"
curl -fsS "$base/salud" | jq -e '.estado == "ok"' >/dev/null

echo "2) vitrina y producto"
curl -fsS "$base/" | grep -q 'application/ld+json'
producto=$(curl -fsS "$base/sitemap.xml" | grep -o '/p/[a-z0-9-]*' | head -1)
curl -fsS "$base$producto" | grep -q 'wa.me/'

echo "3) perfil UCP"
curl -fsS "$base/.well-known/ucp" | jq -e '.ucp.version == "2026-08-25" and (.ucp.capabilities | has("dev.ucp.shopping.catalog.search"))' >/dev/null

echo "4) búsqueda UCP por REST"
curl -fsS -X POST "$base/ucp/catalog/search" \
  -H 'UCP-Agent: profile="https://prueba.example/.well-known/ucp"' \
  -H 'Request-Id: prueba-en-vivo' \
  -d '{"catalog":{"filters":{},"pagination":{"limit":3}}}' \
  | jq -e '(.products | length) > 0 and (.products[0].variants[0].price.amount | type) == "number"' >/dev/null

echo "5) llms.txt"
curl -fsS "$base/llms.txt" | grep -q '/.well-known/ucp'

echo "6) MCP con el cliente oficial"
node "$(dirname "$0")/prueba_mcp.mjs" "$base/mcp"

echo "Todo en orden en $base"
