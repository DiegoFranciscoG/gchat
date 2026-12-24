# Etapa 1: compila TypeScript y deja solo las dependencias de ejecución.
FROM node:26.15.1-trixie-slim AS construir
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev --ignore-scripts && mkdir -p /datos

# Etapa 2: distroless (sin shell, sin npm, sin gestor de paquetes) y usuario sin privilegios.
FROM gcr.io/distroless/nodejs24-debian13:nonroot@sha256:5fdb66b60fd1637afb585b529db7d4a3c58df77d6deecae93e6fb918844497fe
ENV NODE_ENV=production \
    PORT=8787 \
    HOST=0.0.0.0 \
    GCHAT_DB=/datos/gchat.db
WORKDIR /app
COPY --from=construir /app/node_modules ./node_modules
COPY --from=construir /app/dist ./dist
COPY package.json ./
COPY tienda ./tienda
COPY publico ./publico
COPY --from=construir --chown=10001:10001 /datos /datos
USER 10001:10001
VOLUME ["/datos"]
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD ["/nodejs/bin/node", "-e", "fetch('http://127.0.0.1:8787/salud').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
ENTRYPOINT ["/nodejs/bin/node", "--disable-warning=ExperimentalWarning"]
CMD ["dist/node.js"]
