#!/bin/sh
# Starts every part of the app inside one container. The show's data is made fresh on each start.
set -eu

# Always a new database: after a restart nobody remembers what was broken, so nothing may still be broken.
data=/var/lib/postgresql/show
rm -rf "$data"
install -d -o postgres -m 700 "$data"
# Passwords are checked for local connections too, because every part lives on this one machine.
head -c 24 /dev/urandom | base64 > /tmp/setup
chown postgres /tmp/setup
gosu postgres initdb -D "$data" --auth-host=scram-sha-256 --auth-local=peer --pwfile=/tmp/setup >/dev/null
rm /tmp/setup
gosu postgres pg_ctl -D "$data" -o "-c listen_addresses=''" -w start >/dev/null
gosu postgres createdb show
gosu postgres psql -q -v ON_ERROR_STOP=1 -d show -f /hosting/init.sql
gosu postgres pg_ctl -D "$data" -w stop >/dev/null

# The host picks the port.
sed "s/listen 8080/listen ${PORT:-8080}/" /hosting/nginx.conf > /etc/nginx/nginx.conf
exec supervisord -c /hosting/supervisord.conf
