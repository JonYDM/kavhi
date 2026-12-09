#!/usr/bin/env bash
# Obtiene el primer certificado Let's Encrypt para el dominio DuckDNS.
# Ejecutar UNA vez, con el puerto 80 libre (antes de levantar el proxy) y el dominio ya apuntando al EC2.
# Uso: ./init-cert.sh midominio.duckdns.org correo@ejemplo.com
set -euo pipefail

DOMAIN="${1:?dominio}"; EMAIL="${2:?correo}"
docker volume create shared_certs >/dev/null 2>&1 || true

# El volumen del compose se llama <proyecto>_certs; ajusta si usas otro nombre de proyecto.
VOLUME="${CERTS_VOLUME:-shared_certs}"

docker run --rm -p 80:80 -v "${VOLUME}:/etc/letsencrypt" certbot/certbot certonly \
  --standalone -d "$DOMAIN" --email "$EMAIL" --agree-tos --no-eff-email --non-interactive

echo "Certificado emitido en el volumen ${VOLUME}."
echo "Levanta la infra compartida con: COMPOSE_PROJECT_NAME=shared docker compose up -d"
