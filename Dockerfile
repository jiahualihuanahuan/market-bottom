# Market Bottom — standalone Node server.
# Build context is the repo root. No secrets are copied in.

FROM node:22-bookworm-slim AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .
ENV VITE_AUTH_ENABLED=false
ENV MARKET_BOTTOM_TARGET=docker
RUN npm run build:docker

FROM node:22-bookworm-slim AS run
WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000

COPY --from=build /app/.output ./.output

EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]
