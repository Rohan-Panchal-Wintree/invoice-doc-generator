
# ==========================================
# Stage 1: Build React frontend
# ==========================================

FROM node:22-bookworm-slim AS client-builder

WORKDIR /app/client

COPY client/package*.json ./

RUN npm ci --include=dev

COPY client/ ./

RUN npm run build


# ==========================================
# Stage 2: Prepare production server
# ==========================================

FROM node:22-bookworm-slim AS production

WORKDIR /app/server

ENV NODE_ENV=production
ENV PORT=10000
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

# Install backend dependencies
COPY server/package*.json ./

RUN npm ci --omit=dev

# Install Chromium and required system dependencies
RUN npx playwright install --with-deps chromium

# Copy backend source and website templates
COPY server/ ./

# Copy the compiled React frontend
COPY --from=client-builder /app/client/dist /app/client/dist

# Expose application port
EXPOSE 10000

# Start Express server
CMD ["npm", "start"]
