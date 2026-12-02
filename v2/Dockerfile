FROM node:22-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-bookworm-slim AS builder
WORKDIR /app
RUN apt-get update && apt-get install --no-install-recommends -y openssl && rm -rf /var/lib/apt/lists/*
COPY --from=dependencies /app/node_modules ./node_modules
COPY . .
ENV DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build
RUN npm run db:generate
RUN npm run build

FROM clamav/clamav:1.4@sha256:55e069d518bf0306ed598f1b8a3c686ec48dfa58361af2515ecc95df1ae0e9a8 AS clamav-signatures

FROM node:22-bookworm-slim AS runner
WORKDIR /app
RUN apt-get update \
    && apt-get install --no-install-recommends -y ca-certificates clamav-daemon clamav-freshclam openssl tini \
    && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3000
RUN groupadd --system --gid 1001 nodejs && useradd --system --uid 1001 --gid nodejs nextjs
RUN install -d -m 0700 -o nextjs -g nodejs /run/clamav \
    && chown nextjs:nodejs /var/lib/clamav
COPY --from=clamav-signatures --chown=nextjs:nodejs /var/lib/clamav/*.cvd /var/lib/clamav/
COPY docker/clamd.conf docker/freshclam.conf /etc/clamav/
COPY --chmod=755 docker/entrypoint.sh /usr/local/bin/onetimeview-entrypoint
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/scripts/purge.mjs ./scripts/purge.mjs
USER nextjs
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 CMD node -e 'fetch("http://127.0.0.1:3000/api/health").then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))'
ENTRYPOINT ["/usr/bin/tini", "-g", "--", "onetimeview-entrypoint"]
CMD ["node", "server.js"]
