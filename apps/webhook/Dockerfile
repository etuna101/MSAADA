FROM node:20-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.34.9 --activate
WORKDIR /app

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/webhook/package.json apps/webhook/
RUN pnpm install --frozen-lockfile --filter @msaada/shared --filter @msaada/webhook

COPY packages/shared packages/shared
COPY apps/webhook apps/webhook
RUN pnpm --filter @msaada/shared build && pnpm --filter @msaada/webhook build

FROM node:20-alpine AS runtime
RUN corepack enable && corepack prepare pnpm@10.34.9 --activate
WORKDIR /app
ENV NODE_ENV=production

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json packages/shared/
COPY apps/webhook/package.json apps/webhook/
RUN pnpm install --frozen-lockfile --prod --filter @msaada/shared --filter @msaada/webhook

COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY --from=build /app/apps/webhook/dist apps/webhook/dist

EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3001/health || exit 1

CMD ["node", "apps/webhook/dist/index.js"]
