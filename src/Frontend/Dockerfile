FROM node:22-alpine AS builder
WORKDIR /app

COPY src/Frontend/package*.json ./
RUN npm ci

COPY src/Frontend/ ./
ARG VITE_SUPPORT_EMAIL=kdcldhhh@vimaru.edu.vn
ENV VITE_SUPPORT_EMAIL=${VITE_SUPPORT_EMAIL}
RUN npm run build

FROM nginx:1.30.9-alpine AS runner
WORKDIR /usr/share/nginx/html

RUN apk upgrade --no-cache && rm -rf ./*

COPY --from=builder /app/dist .
ENV PUBLIC_FRONTEND_URL=http://localhost:8080
ENV SURVEY_TRUSTED_EDGE=unix:
COPY deploy/nginx/default.conf /etc/nginx/templates/default.conf.template
COPY --chmod=755 deploy/nginx/25-survey-log.sh /docker-entrypoint.d/25-survey-log.sh

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD authority="${PUBLIC_FRONTEND_URL#*://}"; \
      wget --quiet --tries=1 --spider --header="Host: ${authority%%/*}" http://127.0.0.1/healthz

CMD ["nginx", "-g", "daemon off;"]
