FROM node:22-bookworm AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
COPY backend/prisma ./backend/prisma
RUN npm ci --no-audit --no-fund
COPY backend ./backend
COPY frontend ./frontend
RUN npm run build

FROM node:22-bookworm
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app /app
USER node
EXPOSE 5000
CMD ["sh","-c","npm run db:deploy && exec node backend/dist/server.js"]

