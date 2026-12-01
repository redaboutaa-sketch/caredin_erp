# CaredIn Finance Hub POC - production image (Next.js standalone, embedded SQLite).
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM node:22-bookworm-slim
ENV NODE_ENV=production PORT=3100 HOSTNAME=0.0.0.0 ERP_DB_PATH=/data/finance.db
WORKDIR /app
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/db ./db
COPY --from=build /app/samples ./samples
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3100
CMD ["node", "--no-warnings", "server.js"]
