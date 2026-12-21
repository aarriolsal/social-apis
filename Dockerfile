# Builds the frontend and runs the API server, which also serves it.
FROM oven/bun:1 AS build
WORKDIR /app
COPY package.json bun.lock ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/threads/package.json packages/threads/
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build

FROM oven/bun:1
WORKDIR /app
COPY --from=build /app .
ENV PORT=3000
EXPOSE 3000
CMD ["bun", "run", "apps/api/src/index.ts"]
