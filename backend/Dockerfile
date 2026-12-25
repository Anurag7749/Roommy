FROM node:20-alpine

WORKDIR /app

COPY package.json package-lock.json ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
RUN npm ci

COPY backend/ ./backend/
RUN npx prisma generate --schema backend/prisma/schema.prisma

WORKDIR /app/backend

EXPOSE 3001

CMD ["node", "src/index.js"]
