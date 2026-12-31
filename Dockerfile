# The whole app in one container, for hosts that run a single one (Railway finds this file by itself).
# docker-compose.yml is still the way to run it on a computer or in Codespaces.
FROM node:22-alpine AS pages
WORKDIR /web
COPY web/package*.json ./
RUN npm ci
COPY web/ .
RUN npm run build

FROM redis:7-alpine AS redis
FROM nginx:1-alpine AS nginx
FROM python:3.13-alpine3.25 AS python

FROM postgres:17-alpine3.25
COPY --from=python /usr/local/ /usr/local/
COPY --from=redis /usr/local/bin/redis-server /usr/local/bin/
COPY --from=nginx /usr/sbin/nginx /usr/sbin/
COPY --from=nginx /usr/lib/libpcre2-8.so.0 /usr/lib/
COPY --from=nginx /etc/nginx/mime.types /etc/nginx/

COPY backend/requirements.txt /tmp/
RUN pip install --no-cache-dir -r /tmp/requirements.txt "supervisor>=4.2,<5"

# Every part runs as its own user, so none can read another's passwords.
# Only the front door and the turn keeper may open the judge's socket.
RUN addgroup -S front \
 && for name in show detective judge inspector turn redis nginx; do adduser -S -D -H "$name"; done \
 && addgroup nginx front && addgroup turn front \
 && install -d -o judge -g front -m 750 /run/judge \
 && install -d -o inspector -m 700 /data \
 && install -d -o nginx /run/nginx

COPY backend/ /app/
COPY db/init.sql redis/redis.conf hosting/ /hosting/
COPY --from=pages /web/dist /usr/share/nginx/html

WORKDIR /app
ENV NEBIUS_MOCK=on PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
EXPOSE 8080
ENTRYPOINT []
CMD ["sh", "/hosting/start.sh"]
