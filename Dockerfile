# Builds the frontend and runs the API server, which also serves it.
FROM oven/bun:1 AS build
WORKDIR /app
COPY package.json bun.lock ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/browser/package.json packages/browser/
COPY packages/core/package.json packages/core/
COPY packages/db/package.json packages/db/
COPY packages/instagram/package.json packages/instagram/
COPY packages/x/package.json packages/x/
COPY packages/threads/package.json packages/threads/
COPY packages/tiktok/package.json packages/tiktok/
COPY packages/telegram/package.json packages/telegram/
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build

FROM oven/bun:1
# Chromium for the accounts (packages/browser) and fonts for the pages it opens.
RUN apt-get update \
  && apt-get install -y --no-install-recommends chromium fonts-liberation fonts-dejavu-core fonts-noto-color-emoji \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app .
# The data volume (accounts, Chrome profiles) is only for the app's user.
RUN mkdir -p /data && chown bun:bun /data && chmod 700 /data
ENV PORT=3000 \
  DATA_DIR=/data \
  CHROME_BIN=/usr/bin/chromium \
  # No keyring in the container: the volume's permissions protect the session cookies.
  CHROME_PASSWORD_STORE=basic \
  # No screen: the login page is shown inside the web.
  ACCOUNTS_LOGIN=remote \
  # Chrome's sandbox needs user namespaces, which Docker does not give: the container
  # (non-root, only the networks' own sites) is the barrier instead.
  CHROME_FLAGS="--disable-dev-shm-usage --no-sandbox --lang=es-ES --accept-lang=es-ES,es" \
  LANGUAGE=es_ES:es
USER bun
EXPOSE 3000
CMD ["bun", "run", "apps/api/src/index.ts"]
