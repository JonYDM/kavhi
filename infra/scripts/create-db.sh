#!/usr/bin/env bash
# Crea (de forma idempotente) una base de datos y su usuario dedicado en el Postgres compartido.
# Uso: ./create-db.sh <db> <usuario> <password>
# Ejemplo: ./create-db.sh kahvi_test kahvi_test "$(openssl rand -hex 16)"
set -euo pipefail

DB="${1:?db}"; USUARIO="${2:?usuario}"; PASS="${3:?password}"
[[ "$DB" =~ ^[a-z0-9_]+$ && "$USUARIO" =~ ^[a-z0-9_]+$ ]] || { echo "Nombres inválidos (a-z, 0-9, _)"; exit 1; }
[[ "$PASS" =~ ^[A-Za-z0-9]+$ ]] || { echo "Usa un password alfanumérico (openssl rand -hex 16) para que funcione en la URL de conexión"; exit 1; }

docker exec -i postgres psql -v ON_ERROR_STOP=1 -U postgres <<SQL
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${USUARIO}') THEN
    CREATE ROLE ${USUARIO} LOGIN PASSWORD '${PASS}';
  ELSE
    ALTER ROLE ${USUARIO} PASSWORD '${PASS}';
  END IF;
END \$\$;
SELECT 'CREATE DATABASE ${DB} OWNER ${USUARIO}'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = '${DB}')\gexec
REVOKE ALL ON DATABASE ${DB} FROM PUBLIC;
SQL
echo "Listo: base ${DB} con usuario ${USUARIO}"
