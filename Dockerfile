# syntax=docker/dockerfile:1
# Builds the frontend and runs the API server, which also serves it.
FROM oven/bun:1 AS build
WORKDIR /app
COPY package.json bun.lock ./
# Every package's package.json, in its folder (a new network needs nothing here).
COPY --parents apps/*/package.json packages/*/package.json ./
# No lifecycle scripts: `prepare` installs the git hooks, which mean nothing in an image.
RUN bun install --frozen-lockfile --ignore-scripts
COPY . .
RUN bun run build

# The backup service (apps/backup, target «backup»): pg_dump of the database's own version and
# age, to encrypt the copies, with Bun to run it. Its own user (1000, like the app's), never root.
FROM postgres:18-alpine AS backup
RUN apk add --no-cache age libstdc++ libgcc
COPY --from=oven/bun:1-alpine /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app
COPY --from=build /app .
USER 1000:1000
ENTRYPOINT []
CMD ["bun", "run", "apps/backup/src/index.ts"]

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
