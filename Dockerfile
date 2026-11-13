FROM node:22-slim

WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages ./packages
COPY server ./server

RUN corepack enable && pnpm install --frozen-lockfile --prod=false && pnpm -r --filter '!@reforge/client' build

ENV NODE_ENV=production
ENV REFORGE_ROLE=api
EXPOSE 3000

USER nobody
CMD ["node", "server/dist/main.js"]
