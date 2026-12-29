# syntax=docker/dockerfile:1.7
#
# RadeRah web (React + Vite) production image: builds the SPA and serves it
# through nginx, which also reverse-proxies /api/* to the API container so
# the browser stays on a single origin (cookies never cross origins).
#
#   docker build -t raderah-web .

FROM node:24-alpine AS builder
RUN corepack enable
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
RUN pnpm install --frozen-lockfile --filter @raderah/web...

COPY . .
RUN pnpm --filter @raderah/web build

FROM nginx:1.27-alpine AS runner
COPY deploy/nginx-web.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
CMD ["nginx", "-g", "daemon off;"]
