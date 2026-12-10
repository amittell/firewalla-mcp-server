# Multi-stage build for optimal image size
# Node 22 retains linux/arm/v7 alongside amd64 and arm64. Pin the patched
# multi-platform index and keep the existing Alpine 3.24 minor.
# https://nodejs.org/en/blog/vulnerability/december-2026-security-releases
FROM node:22.24.0-alpine3.24@sha256:c61d3350ca158f233d0089b94230c2225bbad04cf25d7c7b9f7dd1a113ff8a75 AS builder

# Execute the security-floor check with this platform's actual Node binary.
COPY scripts/assert-container-node.cjs /tmp/assert-container-node.cjs
RUN node /tmp/assert-container-node.cjs && rm /tmp/assert-container-node.cjs

# Install build dependencies for native modules
RUN apk add --no-cache python3 make g++

# Set working directory
WORKDIR /app

# Copy package files
COPY package*.json ./

# Install all dependencies
RUN npm ci

# Copy source code
COPY . .

# Build the application
RUN npm run build

# Production stage
FROM node:22.24.0-alpine3.24@sha256:c61d3350ca158f233d0089b94230c2225bbad04cf25d7c7b9f7dd1a113ff8a75 AS production

# Execute the security-floor check with this platform's actual Node binary.
COPY scripts/assert-container-node.cjs /tmp/assert-container-node.cjs
RUN node /tmp/assert-container-node.cjs && rm /tmp/assert-container-node.cjs

# Install dumb-init for proper signal handling
RUN apk add --no-cache dumb-init

# Create non-root user
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nodejs -u 1001

# Set working directory
WORKDIR /app

# Copy package files
COPY package*.json ./

# Install only production dependencies
RUN npm ci --omit=dev && \
    npm cache clean --force

# Copy built application from builder
COPY --from=builder /app/dist ./dist

# Copy documentation
COPY --from=builder /app/docs ./docs
COPY README.md LICENSE ./

# Change ownership to nodejs user
RUN chown -R nodejs:nodejs /app

# Switch to non-root user
USER nodejs

# Set environment variables
ENV NODE_ENV=production

# With MCP_TRANSPORT=http the server listens on 127.0.0.1 unless told
# otherwise, which inside a container no published port (-p 3000:3000)
# reaches. Listen on every interface of the container instead. On that
# address the server does not start without MCP_HTTP_BEARER_TOKEN, unless
# MCP_HTTP_ALLOW_NO_TOKEN=true. The default stdio transport ignores this.
ENV MCP_HTTP_HOST=0.0.0.0

# Note: MCP servers use stdio, not HTTP ports
# Health check for stdio-based service
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD test -f /app/dist/server.js || exit 1

# Use dumb-init to handle signals properly
ENTRYPOINT ["dumb-init", "--"]

# Run the MCP server
CMD ["node", "dist/server.js"]

# Labels for metadata
LABEL org.opencontainers.image.title="Firewalla MCP Server"
LABEL org.opencontainers.image.description="MCP server for Firewalla MSP API integration"
LABEL org.opencontainers.image.version="2.1.1"
LABEL org.opencontainers.image.authors="Alex Mittell <mittell@me.com>"
LABEL org.opencontainers.image.source="https://github.com/amittell/firewalla-mcp-server"
LABEL org.opencontainers.image.licenses="MIT"
