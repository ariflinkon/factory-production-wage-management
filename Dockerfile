FROM node:22-bookworm-slim AS build
# openssl ছাড়া prisma ভুল engine নামায়
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && corepack enable
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile && pnpm db:generate && pnpm build

FROM node:22-bookworm-slim
# chromium: বাংলা PDF; postgresql-client-16: backup; rclone: backup-এর আলাদা কপি
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl curl gnupg chromium rclone tini \
 && curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc | gpg --dearmor -o /usr/share/keyrings/pgdg.gpg \
 && echo "deb [signed-by=/usr/share/keyrings/pgdg.gpg] https://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" > /etc/apt/sources.list.d/pgdg.list \
 && apt-get update && apt-get install -y --no-install-recommends postgresql-client-16 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app /app
RUN mkdir -p /data/storage /data/backups && chown -R node:node /data
USER node
ENV NODE_ENV=production PORT=4000 WEB_DIR=/app/apps/web/out STORAGE_DIR=/data/storage ERASED_LOG=/data/erased.jsonl BACKUP_DIR=/data/backups CHROMIUM_PATH=/usr/bin/chromium
WORKDIR /app/apps/api
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s CMD curl -fs http://localhost:4000/healthz || exit 1
ENTRYPOINT ["tini", "--"]
CMD ["node", "dist/main.js"]
