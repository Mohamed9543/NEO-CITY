#!/bin/sh
# Prepares what Nginx needs before it starts.
set -eu
printf 'return 308 "%s$request_uri";\n' "${PUBLIC_URL:-https://localhost:8443}" > /tmp/redirect.conf

# Without a certificate in /etc/nginx/certs, create a self-signed one so that HTTPS works for a first try.
cd /etc/nginx/certs
if [ ! -s tls.crt ] || [ ! -s tls.key ]; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 365 -keyout tls.key -out tls.crt -subj "/CN=localhost" -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" 2>/dev/null
  echo "Created a self-signed certificate. Replace it before going live."
fi
