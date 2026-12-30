# syntax=docker/dockerfile:1.7

FROM cgr.dev/chainguard/node@sha256:1337e46155b1f8bed9868e4a2802c2cb64008eaff61d385364eb3f58a2e0b6a0 AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

FROM cgr.dev/chainguard/node@sha256:1337e46155b1f8bed9868e4a2802c2cb64008eaff61d385364eb3f58a2e0b6a0 AS build
WORKDIR /app
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY package.json package-lock.json astro.config.mjs tsconfig.json ./
COPY src/ ./src/
COPY public/ ./public/
RUN npm ci --ignore-scripts && npm run build

FROM cgr.dev/chainguard/node@sha256:1337e46155b1f8bed9868e4a2802c2cb64008eaff61d385364eb3f58a2e0b6a0 AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

FROM cgr.dev/chainguard/node@sha256:1337e46155b1f8bed9868e4a2802c2cb64008eaff61d385364eb3f58a2e0b6a0 AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=4321

COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json package-lock.json server.mjs ./

USER node
EXPOSE 4321

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4321)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Least privilege: read the app, write scratch space, use the network. No
# child processes, workers or native addons.
ENTRYPOINT ["node"]
CMD ["--permission", "--allow-fs-read=/app", "--allow-fs-read=/tmp", "--allow-fs-write=/tmp", "--allow-net", "server.mjs"]
