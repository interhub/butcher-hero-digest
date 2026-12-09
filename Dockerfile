FROM node:22.23.2-alpine3.23

ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY config ./config
COPY fixtures ./fixtures
COPY public ./public
COPY src ./src

# A named volume mounted here inherits the owner, so the server can write as non-root.
RUN mkdir data && chown node:node data
USER node

EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO /dev/null "http://127.0.0.1:${PORT}/health" || exit 1

CMD ["node", "--disable-warning=ExperimentalWarning", "src/server.ts"]
