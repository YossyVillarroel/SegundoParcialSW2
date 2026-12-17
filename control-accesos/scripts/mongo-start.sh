#!/bin/bash
set -e
if [ ! -s /run/access-key/keyfile ]; then
  openssl rand -base64 756 > /run/access-key/keyfile
fi
chown mongodb:mongodb /run/access-key/keyfile
chmod 400 /run/access-key/keyfile
exec docker-entrypoint.sh mongod --replSet access-rs --keyFile /run/access-key/keyfile --bind_ip_all
