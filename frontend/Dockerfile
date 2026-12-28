# Build from the repository root: docker build -f frontend/Dockerfile .
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci --workspace frontend --no-audit --no-fund
COPY infrastructure/nginx/security-headers.conf infrastructure/nginx/
COPY frontend frontend
RUN npm run build --workspace frontend

# The official image: security fixes reach it weeks before the "unprivileged" variant. It still runs as user 101.
FROM nginx:1.30-alpine
RUN apk upgrade --no-cache && apk add --no-cache openssl && mkdir -p /etc/nginx/certs && chown 101:101 /etc/nginx/certs
COPY infrastructure/nginx/nginx.conf /etc/nginx/nginx.conf
COPY infrastructure/nginx/security-headers.conf /etc/nginx/security-headers.conf
COPY --chmod=755 infrastructure/nginx/prepare.sh /docker-entrypoint.d/05-prepare.sh
COPY --from=build /app/frontend/dist /usr/share/nginx/html
USER 101
EXPOSE 8080 8443
HEALTHCHECK --interval=15s --timeout=4s --start-period=10s --retries=4 CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
