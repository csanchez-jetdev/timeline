# syntax=docker/dockerfile:1

# Le site est statique : il se construit une seule fois, sur la plateforme qui
# lance le build, puis nginx le sert sur chaque architecture visée.
FROM --platform=$BUILDPLATFORM node:24-slim AS build
RUN npm install --global pnpm@12
WORKDIR /app
COPY . .
# La mesure d'audience est inscrite dans le HTML au moment du generate :
# sans identifiant de site, elle reste désactivée.
ARG NUXT_PUBLIC_RYBBIT_SITE_ID
ARG NUXT_PUBLIC_RYBBIT_HOST=https://app.rybbit.io
# Les sessions à plusieurs passent par le relais (relay/) : sans son adresse, elles n'apparaissent pas.
ARG NUXT_PUBLIC_COLLAB_URL
# L'adresse publique du site, écrite dans /sitemap.xml.
ARG NUXT_SITE_URL
RUN pnpm install --frozen-lockfile && pnpm generate

FROM caddy:2-alpine
COPY <<'EOF' /etc/caddy/Caddyfile
:8080 {
	root * /srv
	encode
	try_files {path} {path}/index.html =404
	file_server
	handle_errors {
		rewrite /{err.status_code}.html
		file_server
	}
}
EOF
COPY --from=build /app/.output/public /srv
USER nobody
EXPOSE 8080
