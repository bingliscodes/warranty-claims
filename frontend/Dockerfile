# Stage 1: build the app with Node.
FROM node:24-alpine AS build
WORKDIR /app

# Dependencies first, so Docker reuses this layer until package-lock.json changes.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# Stage 2: only Caddy, the built files and the Caddyfile. Caddy serves the app and passes
# /api to the backend (design §17).
FROM caddy:2.11.9-alpine
COPY --from=build /app/dist /srv
COPY Caddyfile /etc/caddy/Caddyfile
