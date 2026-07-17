# ─── Stage 1: Build ─────────────────────────────────────────────────────
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package files first for better layer caching
COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/
RUN rm -f package-lock.json && npm install --omit=dev && \
    cp -R node_modules /tmp/prod_node_modules && \
    npm install

# Copy source
COPY apps/api/ ./apps/api/

# Build
RUN npm run build --workspace=api

# ─── Stage 2: Production ────────────────────────────────────────────────
FROM node:20-alpine AS production

WORKDIR /app

# Create non-root user
RUN addgroup -g 1001 -S flowforge && \
    adduser -S flowforge -u 1001

# Copy production deps and built output
COPY --from=builder /tmp/prod_node_modules ./node_modules
COPY --from=builder /app/apps/api/dist ./dist
COPY --from=builder /app/apps/api/package.json ./

# Set environment
ENV NODE_ENV=production
ENV PORT=3000

# Switch to non-root
USER flowforge

EXPOSE 3000

CMD ["node", "dist/src/main.js"]
