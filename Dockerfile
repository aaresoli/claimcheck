# ClaimCheck — production container (optional). Runs fully offline in mock mode; pass ANTHROPIC_API_KEY to enable LLM mode.
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build
RUN npm prune --omit=dev

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production

# Ensure runtime directories exist and are owned by node user
RUN mkdir -p /app/.runtime /app/.study && chown -R node:node /app

COPY --chown=node:node --from=build /app ./

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD node -e 'fetch("http://127.0.0.1:3000/api/health").then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))'

CMD ["npx", "next", "start", "-p", "3000"]
