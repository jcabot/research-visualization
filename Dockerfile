# syntax=docker/dockerfile:1

ARG NODE_VERSION=22
FROM node:${NODE_VERSION}-bookworm-slim AS build

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/* \
  && corepack enable \
  && corepack prepare pnpm@10.33.3 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps ./apps
COPY packages ./packages

RUN pnpm install --frozen-lockfile
ENV VISUALIZER_BASE=/visualizer/
RUN pnpm --filter @research-vis/admin build \
  && pnpm --filter @research-vis/visualizer build

FROM node:${NODE_VERSION}-bookworm-slim AS runtime

ENV NODE_ENV=production \
    PORT=8080 \
    HOST=0.0.0.0 \
    DATA_DIR=/data \
    ADMIN_DIST=/app/apps/admin/dist \
    VISUALIZER_DIST=/app/apps/visualizer/dist

WORKDIR /app

RUN corepack enable \
  && corepack prepare pnpm@10.33.3 --activate \
  && mkdir -p /data

COPY --from=build /app /app

EXPOSE 8080
CMD ["pnpm", "--filter", "@research-vis/server", "start"]
