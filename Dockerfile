FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY packages/core packages/core
COPY packages/relay packages/relay
RUN npm install --omit=dev --workspace @chronicle/core --workspace @chronicle/relay --include-workspace-root=false
ENV DATA_DIR=/data PORT=8787
VOLUME /data
EXPOSE 8787
CMD ["node", "packages/relay/src/index.js"]
