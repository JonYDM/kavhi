#!/bin/sh
# Prepara lo que el ambiente necesita ANTES de levantar los contenedores:
#   1. Su red propia (kahvi-<STAGE>-net) y conecta a ella edge-proxy y shared-postgres.
#   2. Su base de datos y su usuario en el Postgres compartido, con acceso solo a esa base.
# Idempotente: se ejecuta en cada despliegue.
# Variables (del Secret file del ambiente): STAGE, DB_NAME, DB_USER, DB_PASSWORD.
# No necesita la clave de root: psql corre dentro del contenedor por socket local.
set -eu

: "${STAGE:?}" "${DB_NAME:?}" "${DB_USER:?}" "${DB_PASSWORD:?}"
echo "$DB_NAME$DB_USER" | grep -Eq '^[a-z0-9_]+$' || { echo "DB_NAME/DB_USER: solo a-z, 0-9 y _"; exit 1; }
# La clave va dentro de la URL de conexión: alfanumérica para no tener que escaparla.
echo "$DB_PASSWORD" | grep -Eq '^[A-Za-z0-9]{16,}$' || { echo "DB_PASSWORD: alfanumérica de 16+ caracteres"; exit 1; }

RED="kahvi-${STAGE}-net"

docker network inspect "$RED" >/dev/null 2>&1 || docker network create "$RED"
for c in edge-proxy shared-postgres; do
  docker network inspect "$RED" --format '{{range .Containers}}{{.Name}} {{end}}' | grep -qw "$c" \
    || docker network connect "$RED" "$c"
done

i=0
until docker exec shared-postgres pg_isready -U postgres >/dev/null 2>&1; do
  i=$((i + 1)); [ "$i" -gt 30 ] && { echo "Postgres no responde"; exit 1; }
  sleep 2
done

# Los valores entran como variables de psql (:'x' y :"x"), así psql los cita y no hay inyección.
docker exec -i shared-postgres psql -U postgres -v ON_ERROR_STOP=1 -q \
  -v db="$DB_NAME" -v usr="$DB_USER" -v pw="$DB_PASSWORD" <<'SQL'
SELECT format('CREATE ROLE %I LOGIN', :'usr')
 WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'usr')\gexec
ALTER ROLE :"usr" WITH LOGIN PASSWORD :'pw';
SELECT format('CREATE DATABASE %I OWNER %I', :'db', :'usr')
 WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'db')\gexec
-- Nadie más puede conectarse a esta base (aísla test de prod y de otros proyectos).
REVOKE CONNECT, TEMPORARY ON DATABASE :"db" FROM PUBLIC;
GRANT CONNECT, TEMPORARY ON DATABASE :"db" TO :"usr";
SQL
echo "Red $RED y base $DB_NAME listas"
