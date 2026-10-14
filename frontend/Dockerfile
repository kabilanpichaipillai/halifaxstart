# Build the Vite app, then serve the static files with nginx (which also proxies /api to the backend).
FROM node:24-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# Vite inlines VITE_* variables at build time. Defaults to the in-browser mock auth API until the
# FastAPI auth endpoints exist; build with VITE_USE_MOCK_API=false to call the real backend.
ARG VITE_USE_MOCK_API=true
ENV VITE_USE_MOCK_API=$VITE_USE_MOCK_API
RUN npm run build

FROM nginx:1.27-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80
