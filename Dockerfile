
# syntax=docker/dockerfile:1

# ---- Base ----
FROM node:22-slim AS base

RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app


# ---- Dependencies ----
FROM base AS deps

COPY package.json package-lock.json ./
COPY server/package.json server/
COPY client/package.json client/

RUN npm ci


# ---- Build ----
FROM deps AS build

COPY . .

RUN npm run build \
    && npx prisma generate --schema server/prisma/schema.prisma


# ---- Production dependencies ----
FROM deps AS production-deps

RUN npm prune --omit=dev


# ---- Runtime ----
FROM base AS runtime

ENV NODE_ENV=production

COPY --from=production-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/server/package.json server/
COPY --from=build --chown=node:node /app/server/dist server/dist
COPY --from=build --chown=node:node /app/server/prisma server/prisma
COPY --from=build --chown=node:node /app/client/dist client/dist

USER node

EXPOSE 3000

CMD ["sh", "-c", "npx prisma migrate deploy --schema server/prisma/schema.prisma && node server/dist/index.js"]
