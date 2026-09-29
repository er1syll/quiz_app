FROM node:22-slim

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .
USER node
# BOT_TOKEN and WEBAPP_URL come from docker-compose.yml.
CMD ["node", "--import", "tsx", "src/index.ts"]
