# syntax=docker/dockerfile:1.7
# RadeRah API — production image.
# Build from the repository root (the pnpm workspace root):
#   docker build -f apps/api/Dockerfile -t raderah-api .
ARG NODE_IMAGE=node:24-alpine

# ---------- dependencies + build ----------
FROM ${NODE_IMAGE} AS build
RUN corepack enable && corepack prepare pnpm@12.31.0 --activate
WORKDIR /app
# Workspace manifests first so the dependency layer is cached.
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/package.json
RUN --mount=type=cache,id=raderah-pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --filter @raderah/api...
COPY apps/api apps/api
# Prisma client is generated (not committed) and compiled into dist by nest build.
RUN pnpm --filter @raderah/api db:generate \
    && pnpm --filter @raderah/api build

# ---------- runtime ----------
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production PORT=4000 FONTCONFIG_PATH=/etc/fonts FONTCONFIG_FILE=/etc/fonts/fonts.conf
RUN apk add --no-cache fontconfig font-noto-arabic \
    && corepack enable && corepack prepare pnpm@12.31.0 --activate \
    && addgroup -S raderah && adduser -S -G raderah -h /app raderah
COPY apps/api/fontconfig-raderah.conf /etc/fonts/conf.d/49-raderah.conf
RUN fc-cache -f
WORKDIR /app
COPY --from=build --chown=raderah:raderah /app /app
# The generated client's TS sources are not needed at runtime; the compiled
# output in dist/ is. Keep prisma/ (migrations) and prisma.config.ts for
# `prisma migrate deploy`, which runs at container start.
USER raderah
EXPOSE 4000
# Prisma CLI + migrations run before the server starts; a failed or drifted
# migration aborts the start instead of serving against the wrong schema.
COPY --chown=raderah:raderah apps/api/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh
HEALTHCHECK --interval=15s --timeout=5s --start-period=40s --retries=4 \
  CMD wget -qO- http://127.0.0.1:4000/api/v1/health/ready >/dev/null || exit 1
ENTRYPOINT ["docker-entrypoint.sh"]
