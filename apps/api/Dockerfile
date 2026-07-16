# ─── Stage 1: Build ─────────────────────────────────────────────────────
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package files first for better layer caching
COPY apps/api/package*.json ./
RUN npm ci --only=production && \
    cp -R node_modules /tmp/prod_node_modules && \
    npm ci

# Copy source
COPY apps/api/ .

# Build
RUN npm run build

# ─── Stage 2: Production ────────────────────────────────────────────────
FROM node:20-alpine AS production

WORKDIR /app

# Create non-root user
RUN addgroup -g 1001 -S flowforge && \
    adduser -S flowforge -u 1001

# Copy production deps and built output
COPY --from=builder /tmp/prod_node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/package.json ./

# Set environment
ENV NODE_ENV=production
ENV PORT=3000

# Switch to non-root
USER flowforge

EXPOSE 3000

CMD ["node", "dist/src/main.js"]
