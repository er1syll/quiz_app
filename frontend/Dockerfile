# 1) Build the Mini App.
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# Same-origin API (Caddy proxies it), so VITE_API_URL stays empty.
ARG VITE_BOT_USERNAME=""
ENV VITE_BOT_USERNAME=$VITE_BOT_USERNAME VITE_API_URL=""
RUN npm run build

# 2) Serve it with Caddy, which also proxies /api, /quizzes and /ws to the
#    backend and gets HTTPS certificates automatically (deploy/Caddyfile).
FROM caddy:2-alpine
COPY --from=build /app/dist /srv
