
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
# Stage 2: Production server
# ==========================================

FROM node:22-bookworm-slim AS production

WORKDIR /app/server

ENV NODE_ENV=production
ENV PORT=10000
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

COPY server/package*.json ./

RUN npm ci --omit=dev

RUN npx playwright install --with-deps chromium

COPY server/ ./

COPY --from=client-builder /app/client/dist /app/client/dist

EXPOSE 10000

CMD ["npm", "start"]
