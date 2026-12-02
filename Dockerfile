# syntax=docker/dockerfile:1
FROM node:22-slim

ENV NODE_ENV=production \
    PORT=8080

WORKDIR /app

# Copy manifests first to leverage Docker layer caching
COPY package.json package-lock.json ./
COPY scripts/clean-build.mjs ./scripts/clean-build.mjs

# Install full dependencies (including build tools & tsx/vite plugins) for Vite compilation
RUN npm ci --include=dev --no-audit --no-fund

# Copy application source
COPY . .

# Build frontend bundle into /app/dist and verify output
RUN npm run build && test -f /app/dist/index.html

# Run as non-root user for Cloud Run security best practices
RUN groupadd --system simplify \
    && useradd --system --gid simplify --create-home simplify \
    && chown -R simplify:simplify /app

USER simplify

EXPOSE 8080

CMD ["node", "server.ts"]
