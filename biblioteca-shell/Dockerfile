FROM node:22-alpine AS angular
WORKDIR /app
COPY biblioteca-front/package*.json ./
RUN npm ci --no-audit --no-fund
COPY biblioteca-front/ ./
RUN npx ng build --configuration single-spa

FROM node:22-alpine AS react
WORKDIR /app
COPY control-accesos-web/package*.json ./
RUN npm ci --no-audit --no-fund
COPY control-accesos-web/ ./
RUN npm run build:single-spa

FROM node:22-alpine AS vue
WORKDIR /app
COPY analitica-web/package*.json ./
RUN npm ci --no-audit --no-fund
COPY analitica-web/ ./
RUN npm run build

FROM node:22-alpine AS shell
WORKDIR /app
COPY biblioteca-shell/package*.json ./
RUN npm ci --no-audit --no-fund
COPY biblioteca-shell/ ./
RUN npm run build

FROM node:22-alpine AS offline
COPY --from=shell /app/dist /public
COPY --from=angular /app/dist/single-spa/browser /public/modules/angular
COPY --from=react /app/dist-single-spa /public/modules/react
COPY --from=vue /app/dist /public/modules/vue
COPY biblioteca-shell/sw-template.js /sw-template.js
COPY biblioteca-shell/create-offline-assets.cjs /create-offline-assets.cjs
RUN node /create-offline-assets.cjs
FROM nginx:1.28-alpine
COPY biblioteca-shell/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=offline /public /usr/share/nginx/html
