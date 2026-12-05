FROM node:24.15-alpine3.23 AS build
WORKDIR /app
COPY product/package.json product/package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY product/ ./
RUN npm run build

FROM node:24.15-alpine3.23
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app ./
RUN mkdir -p /app/data && chown node:node /app/data
USER node
EXPOSE 3000
CMD ["node", "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "scripts/start-hosted.mjs"]
