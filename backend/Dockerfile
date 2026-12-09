# syntax=docker/dockerfile:1
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# Etapa de pruebas: `docker build --target test` y luego `docker run <img>` ejecuta npm test.
FROM deps AS test
COPY src ./src
COPY test ./test
CMD ["npm", "test"]

FROM node:22-alpine AS prod
ENV NODE_ENV=production \
    NODE_OPTIONS=--max-old-space-size=96
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "src/server.js"]
