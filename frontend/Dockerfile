# syntax=docker/dockerfile:1
FROM node:22-alpine AS build
ARG VITE_BASE=/
ENV VITE_BASE=$VITE_BASE
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm test && npm run build

FROM nginx:1.27-alpine
# nginx:alpine procesa /etc/nginx/templates/*.template con envsubst al arrancar.
ENV BACKEND_HOST=backend
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=15s --timeout=3s CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1
