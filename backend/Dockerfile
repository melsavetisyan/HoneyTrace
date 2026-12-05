FROM node:22-bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY nest-cli.json tsconfig.json ./
COPY prisma ./prisma
COPY src ./src
RUN npm run build

ENV NODE_ENV=production
USER node
CMD ["sh", "-ec", "export DATABASE_URL=$(node -e 'const url = new URL(process.env.DATABASE_URL); url.hostname = \"postgres\"; url.port = \"5432\"; process.stdout.write(url.href)'); ./node_modules/.bin/prisma migrate deploy; exec node dist/main.js"]
