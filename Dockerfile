# Builds the frontend and runs the API server, which also serves it.
FROM oven/bun:1 AS build
WORKDIR /app
COPY package.json bun.lock ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/accounts/package.json packages/accounts/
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
WORKDIR /app
COPY --from=build /app .
# The data volume (account metadata and sessions) is only for the app's user.
RUN mkdir -p /data && chown bun:bun /data && chmod 700 /data
ENV PORT=3000 \
  DATA_DIR=/data
USER bun
EXPOSE 3000
CMD ["bun", "run", "apps/api/src/index.ts"]
