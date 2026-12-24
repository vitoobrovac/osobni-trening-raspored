FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json yarn.lock ./
RUN corepack enable && yarn install --frozen-lockfile --production=true
COPY server.js ./
COPY lib ./lib
COPY public ./public
ENV FORMA_HOST=0.0.0.0
ENV NODE_ENV=production
CMD ["node", "server.js"]
