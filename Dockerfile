# ── Web SPA builder ───────────────────────────────────────────────────────────
FROM node:20-alpine AS web-builder

WORKDIR /app/web

COPY web/package*.json ./
RUN npm ci

COPY web/ ./
RUN npm run build

# ── API builder ───────────────────────────────────────────────────────────────
FROM node:20-alpine AS api-builder

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY tsconfig*.json nest-cli.json ./
COPY src/ ./src/

RUN npm run build

# ── Production image ──────────────────────────────────────────────────────────
FROM node:20-alpine AS runner

WORKDIR /app

RUN apk add --no-cache curl

COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts

COPY --from=api-builder /app/dist ./dist
COPY --from=web-builder /app/web/dist ./web/dist

EXPOSE 3000

CMD ["node", "dist/main"]
