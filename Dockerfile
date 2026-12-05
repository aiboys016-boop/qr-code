# DineMitra demo — ONE container (backend + frontend) for Render free plan.
# Based on the upstream server/ and client/ Dockerfiles (ResturantQR, AGPL-3.0).

# --- backend deps + prisma client ---
FROM node:24-alpine AS server
RUN apk add --no-cache openssl python3 make g++ linux-headers eudev-dev libusb-dev pkgconfig
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm install && npm cache clean --force
COPY server/ ./
RUN npx prisma generate

# --- frontend production build ---
FROM node:24-alpine AS client
WORKDIR /app/client
COPY client/package.json client/package-lock.json ./
RUN npm ci
COPY client/ ./
ENV BACKEND_URL=http://127.0.0.1:4000 NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# --- runtime ---
FROM node:24-alpine
RUN apk add --no-cache openssl eudev-libs libstdc++
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=server /app/server ./server
COPY --from=client /app/client/.next/standalone ./client
COPY --from=client /app/client/.next/static ./client/.next/static
COPY --from=client /app/client/public ./client/public
COPY deploy/ ./deploy/
EXPOSE 10000
CMD ["sh", "/app/deploy/start.sh"]
