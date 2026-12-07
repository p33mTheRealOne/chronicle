# Relay image: only the protocol library and the relay (no web app, no dev tools). Runs as an unprivileged user.
FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY packages/relay/package.json packages/relay/
COPY packages/cli/package.json packages/cli/
COPY packages/web/package.json packages/web/
RUN npm ci --omit=dev --ignore-scripts --workspace @chronicle/core --workspace @chronicle/relay --include-workspace-root=false \
 && npm cache clean --force
COPY packages/core packages/core
COPY packages/relay packages/relay
# the data volume is created here, owned by "node", so a fresh named volume is writable without chown
RUN mkdir /data && chown node:node /data
USER node
ENV DATA_DIR=/data PORT=8787 NODE_ENV=production
VOLUME /data
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s CMD wget -qO- http://127.0.0.1:8787/health >/dev/null || exit 1
CMD ["node", "packages/relay/src/index.js"]
