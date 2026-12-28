# Build from the repository root: docker build -f backend/Dockerfile .
FROM node:24-alpine AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci --omit=dev --workspace backend --no-audit --no-fund

FROM node:24-alpine
RUN apk upgrade --no-cache
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4100
WORKDIR /app/backend
COPY --from=dependencies /app/node_modules /app/node_modules
COPY backend/package.json ./
COPY backend/src ./src
USER node
EXPOSE 4100
HEALTHCHECK --interval=15s --timeout=4s --start-period=40s --retries=4 CMD wget -qO- http://127.0.0.1:4100/health/ready || exit 1
CMD ["node", "src/server.js"]
