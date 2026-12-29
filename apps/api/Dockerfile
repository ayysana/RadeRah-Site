# syntax=docker/dockerfile:1.7
#
# RadeRah API production image.
# Build context: repository root (see docker-compose.prod.yml).
#
#   docker build -f apps/api/Dockerfile -t raderah-api .
#
# The image contains the compiled NestJS app, the Prisma CLI + migrations
# (so `prisma migrate deploy` can run as a one-off container command) and
# production dependencies only.

FROM node:24-alpine AS builder
RUN corepack enable && apk add --no-cache openssl
WORKDIR /app

# Install dependencies first so Docker layer caching survives source edits.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
RUN pnpm install --frozen-lockfile --filter @raderah/api...

COPY apps/api apps/api
RUN pnpm --filter @raderah/api db:generate \
 && pnpm --filter @raderah/api build

FROM node:24-alpine AS runner
RUN apk add --no-cache openssl
ENV NODE_ENV=production
WORKDIR /app

# Copy the workspace manifests and the installed dependency tree. pnpm's
# symlinks are relative, so copying both node_modules directories preserves
# the layout.
COPY --from=builder /app/package.json /app/pnpm-lock.yaml /app/pnpm-workspace.yaml ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/api/package.json ./apps/api/package.json
COPY --from=builder /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/api/prisma ./apps/api/prisma
COPY --from=builder /app/apps/api/prisma.config.ts ./apps/api/prisma.config.ts

USER node
WORKDIR /app/apps/api
EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/main.js"]
