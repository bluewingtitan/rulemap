# Build the portable Nitro output on the builder's native architecture.
FROM --platform=$BUILDPLATFORM node:24-bookworm AS build
WORKDIR /app
ENV NUXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json nuxt.config.ts tsconfig.json ./
RUN npm ci --no-audit --no-fund
COPY app ./app
COPY public ./public
COPY server ./server
COPY shared ./shared
RUN npm run build && mkdir /data

FROM build AS test
COPY tests ./tests
RUN node --test --test-timeout=30000 tests/*.test.mjs

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 NUXT_DATABASE_PATH=/data/rulemap.sqlite
COPY --from=build --chown=node:node /data /data
COPY --from=build /app/.output ./.output
USER node
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + process.env.PORT + '/api/ready').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]
CMD ["node", ".output/server/index.mjs"]
