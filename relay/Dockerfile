# syntax=docker/dockerfile:1

# Le relais des sessions à plusieurs. Contexte de build : la racine du dépôt,
# pour le lockfile ; relay/Dockerfile.dockerignore n'y laisse que le nécessaire.
# `ws` est en JavaScript pur : il s'installe une fois, sur la plateforme du build.
FROM --platform=$BUILDPLATFORM node:24-slim AS build
RUN npm install --global pnpm@12
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY relay/package.json relay/
RUN pnpm install --frozen-lockfile --prod --ignore-scripts --filter timeline-relay

FROM node:24-slim
WORKDIR /app
COPY --from=build /app /app
COPY relay/server.ts relay/
USER node
EXPOSE 8787
CMD ["node", "relay/server.ts"]
