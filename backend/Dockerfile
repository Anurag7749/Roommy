FROM node:20-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
RUN npm ci

COPY backend/ ./backend/
RUN npx prisma generate --schema backend/prisma/schema.prisma

FROM node:20-alpine

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
RUN npm ci --omit=dev

COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=build /app/backend ./backend

RUN chown -R node:node /app
USER node

WORKDIR /app/backend

EXPOSE 3001

CMD ["node", "src/index.js"]
