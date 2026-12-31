# syntax=docker/dockerfile:1

# ---- build: bun installs from bun.lock; Node runs the toolchain (vite, vue-tsc),
# which targets Node (engines: ^22.18 || >=24.12). ----
FROM node:22-bookworm-slim AS build
COPY --from=oven/bun:1.2.18 /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .

# Vite inlines these at build time. Relative values make one image work on any
# origin, behind a proxy that routes /api/, /socket.io/ and /assistant/.
# VITE_SOCKET_URL must be set: when unset, socket.ts falls back to VITE_API_URL,
# and "/api/workspace" would be read as a Socket.IO namespace.
ARG VITE_API_URL=/api
ARG VITE_SOCKET_URL=/
ARG VITE_CHAT_URL=/assistant
# Web Push: the backend's VAPID_PUBLIC_KEY (public by design). Empty builds an
# app whose Settings page reports push as not set up.
ARG VITE_VAPID_PUBLIC_KEY=
ENV VITE_API_URL=$VITE_API_URL \
    VITE_SOCKET_URL=$VITE_SOCKET_URL \
    VITE_CHAT_URL=$VITE_CHAT_URL \
    VITE_VAPID_PUBLIC_KEY=$VITE_VAPID_PUBLIC_KEY
RUN bun run build

# ---- runtime: static files only, non-root nginx on 8080 ----
# The official image, not nginx-unprivileged: that one is rebuilt too rarely to
# pass the release scan. These lines are what running as non-root needs.
FROM nginx:1.31-alpine AS runtime
RUN sed -i -e 's,^pid .*,pid /tmp/nginx.pid;,' -e '/^user /d' /etc/nginx/nginx.conf \
    && chown -R nginx:nginx /var/cache/nginx
USER nginx
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080

# Build metadata. Declared last: a new commit changes these, and nothing above
# should rebuild because of it.
ARG GIT_SHA=unknown
ARG BUILD_TIME=
ENV GIT_SHA=$GIT_SHA BUILD_TIME=$BUILD_TIME
LABEL org.opencontainers.image.revision=$GIT_SHA

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD wget -qO- http://127.0.0.1:8080/ >/dev/null || exit 1
