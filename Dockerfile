# ---------- 1. Compilation de l'interface React ----------
FROM node:22-alpine AS client
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci
COPY client/ ./
ENV VITE_SHOW_DEMO=true
RUN npm run build

# ---------- 2. API Node.js (sert aussi client/dist) ----------
FROM node:22-alpine
WORKDIR /app/server
ENV NODE_ENV=production
COPY server/package*.json ./
RUN npm ci --omit=dev
COPY server/ ./
COPY --from=client /app/client/dist /app/client/dist
USER node
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://localhost:5000/api/health || exit 1
# Schéma idempotent puis démarrage (ajoutez "&& node src/db/seed.js" pour charger les écoles de démonstration)
CMD ["sh", "-c", "node src/db/init.js && node src/db/seed.js && node server.js"]
