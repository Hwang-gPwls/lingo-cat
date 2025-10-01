##########
# Kaia Bot - Dockerfile (apps/bot)
# Multi-stage image using pnpm and Node 20 on Alpine
##########

# Base image with pnpm available via Corepack
FROM node:20-alpine AS base
RUN corepack enable && corepack prepare pnpm@9.0.0 --activate

# Builder stage: install deps and build the bot
FROM base AS build
WORKDIR /app

# Copy workspace manifests first to leverage Docker cache
COPY package.json ./package.json
COPY pnpm-lock.yaml ./pnpm-lock.yaml
COPY pnpm-workspace.yaml ./pnpm-workspace.yaml
COPY tsconfig.base.json ./tsconfig.base.json

# Copy source (apps + packages) for the build
COPY apps ./apps
COPY packages ./packages

# Install all workspace dependencies
RUN pnpm install --frozen-lockfile

# Build only the bot app
RUN pnpm --filter @kaia/bot build

# Runtime stage
FROM node:20-alpine AS production

# Install dumb-init for proper signal handling
RUN apk add --no-cache dumb-init

# Create non-root user
RUN addgroup -g 1001 -S nodejs \
  && adduser -S kaia -u 1001

# Set working directory to the bot app
WORKDIR /app/apps/bot

ENV NODE_ENV=production
ENV PORT=8000

# Copy production dependencies (both root and app-specific for pnpm symlinks)
COPY --from=build /app/node_modules /app/node_modules
COPY --from=build /app/apps/bot/node_modules ./node_modules
COPY --from=build /app/apps/bot/package.json ./package.json
COPY --from=build /app/apps/bot/dist ./dist

# Ensure proper ownership
RUN chown -R kaia:nodejs /app
USER kaia

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:8000/healthz', (res) => process.exit(res.statusCode === 200 ? 0 : 1))" || exit 1

ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "dist/index.js"]


