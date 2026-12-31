FROM node:20-alpine

# Create secure app directory matching production compose volumes
WORKDIR /app

# Enforce production mode
ENV NODE_ENV=production

# Install only production dependencies deterministically without running postinstall scripts
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

# Copy application source (secrets, DBs, backups & tests excluded via .dockerignore)
COPY . .

# Ensure writable runtime directories owned by non-root user
RUN mkdir -p /app/backups /app/uploads && chown -R node:node /app

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Run as unprivileged non-root user
USER node
CMD ["node", "server.js"]
