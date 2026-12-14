# syntax=docker/dockerfile:1
FROM node:22-slim AS base
# Prisma's engines need OpenSSL; slim images don't ship it.
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# ---- build: install everything, compile React + server, then drop dev dependencies
FROM base AS build
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci
COPY . .
RUN npm run build \
    && npm prune --omit=dev \
    && npx prisma generate --schema server/prisma/schema.prisma

# ---- runtime: only what's needed to run
FROM base AS runtime
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/server/package.json server/
COPY --from=build --chown=node:node /app/server/dist server/dist
COPY --from=build --chown=node:node /app/server/prisma server/prisma
COPY --from=build --chown=node:node /app/client/dist client/dist
USER node
EXPOSE 3000
# Apply pending migrations, then start. Render injects PORT.
CMD ["sh", "-c", "npx prisma migrate deploy --schema server/prisma/schema.prisma && node server/dist/index.js"]
