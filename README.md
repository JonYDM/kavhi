# Kahvi Lite ☕

POS ligero para cafeterías: **Mesero → Cocina → Caja**, catálogo, usuarios por rol y métricas del día.
Versión reducida de Kahvi pensada para compartir una instancia de 2 GB con otras apps.

## Stack y consumo real

| Pieza | Tecnología | RAM medida |
|---|---|---|
| Backend | Node 22 + Fastify + `postgres` | **~23 MB** |
| Frontend | React 19 + Vite, servido por `nginx:alpine` | **~7 MB** |
| Base de datos | Postgres 16 compartido (1 contenedor, 1 BD por entorno) | ~40 MB en reposo |

Un entorno completo (backend + frontend) ocupa ~30 MB. Test + prod ≈ 60 MB, sin contar Postgres ni Jenkins.

## Estructura (monorepo)

```
backend/            API REST (Fastify) + pruebas (node:test)
frontend/           SPA React + PWA (manifest y service worker propios) + pruebas (vitest)
infra/
  env/              Config no secreta de test y prod
  shared/           Postgres + proxy inverso HTTPS + certbot (compartido por las apps del equipo)
  scripts/          bootstrap-ec2.sh, create-db.sh, init-cert.sh
docker-compose.yml  Un entorno (test o prod) de esta app
Jenkinsfile         Pipeline único; el comportamiento depende de la rama
.env.example        Variables documentadas (el .env real nunca se sube)
```

## Roles

| Rol | Puede |
|---|---|
| `superadmin` | Todo, incluido crear administradores y CRUD de usuarios/productos |
| `administrador` | CRUD de productos y de personal operativo, métricas, y operar cualquier estación |
| `mesero` | Crear comandas |
| `cocina` | Avanzar comandas (pendiente → preparando → lista) |
| `caja` | Cobrar comandas listas (genera la venta) |

Login con usuario + PIN de 6 dígitos (bcrypt, JWT de 8 h, 10 intentos/min por IP).

## Desarrollo local

```bash
# Backend (sin BD usa memoria y crea usuarios demo; el PIN se imprime en el log)
cd backend && npm install && SEED_PIN=123456 npm run dev      # http://localhost:3000

# Frontend (proxy de /api al backend)
cd frontend && npm install && npm run dev                      # http://localhost:5173
```

Usuarios demo: `superadmin`, `admindemo`, `meserodemo`, `cocinademo`, `cajademo` (PIN = `SEED_PIN`).

## Pruebas

```bash
cd backend  && npm test                                        # unitarias (repo en memoria)
cd backend  && TEST_DATABASE_URL=postgres://... npm test       # integración (Postgres real; BORRA las tablas)
cd frontend && npm test
```

## Flujo de ramas

`main` (solo subida inicial, no se toca) → `develop` (trabajo + pruebas unitarias) →
PR → `test` (pruebas de integración + despliegue de test) → PR → `prod` (despliegue de prod).

## Despliegue en el EC2

1. **Instancia**: `sudo infra/scripts/bootstrap-ec2.sh` (swap 2 GB, Docker, Jenkins limitado a 384 MB de heap, redes Docker).
   Security group: solo **22, 80, 443 y 8080**.
2. **Dominio**: apunta tu subdominio DuckDNS a la IP del EC2.
3. **Certificado** (puerto 80 libre): `infra/scripts/init-cert.sh midominio.duckdns.org correo@x.com`.
4. **Infra compartida**:
   ```bash
   cd infra/shared
   DOMAIN=midominio.duckdns.org POSTGRES_PASSWORD=$(openssl rand -hex 16) docker compose up -d
   ```
   Guarda ese `POSTGRES_PASSWORD`. Las demás apps del equipo se agregan al proxy duplicando un bloque `location`
   en `infra/shared/nginx/default.conf.template` y uniendo su red `*_db` al servicio `postgres`.
5. **Bases y usuarios** (uno por entorno, con contraseñas distintas):
   ```bash
   infra/scripts/create-db.sh kahvi_test kahvi_test "$(openssl rand -hex 16)"
   infra/scripts/create-db.sh kahvi_prod kahvi_prod "$(openssl rand -hex 16)"
   ```
6. **Credenciales en Jenkins** (tipo *Secret text*), para cada entorno `test` y `prod`:
   `kahvi-<env>-db-password` (la de `create-db.sh`), `kahvi-<env>-jwt-secret` (`openssl rand -hex 32`), `kahvi-<env>-seed-pin` (6 dígitos).
7. **Jobs en Jenkins**: dos pipelines *desde SCM* con este repo y `Jenkinsfile`: `kahvi-test` (rama `test`) y `kahvi-prod` (rama `prod`).
   Webhook en GitHub: `http://<dominio>:8080/github-webhook/`.
8. URLs: prod `https://<dominio>/kahvi/` · test `https://<dominio>/kahvi-test/`.

## Seguridad

- Sin CORS abierto: el navegador solo habla con el mismo origen (el Nginx del frontend hace proxy de `/api`).
- Backend y BD sin puertos publicados; solo el proxy expone 80/443.
- Secretos fuera del repo (Jenkins Credentials); `JWT_SECRET` ≥ 32 caracteres obligatorio en producción.
- Validación de esquema en todas las entradas, rate-limit en login, jerarquía de roles en el CRUD de usuarios.

## PWA

Instalable (`manifest.webmanifest` + iconos) y con modo offline: shell y assets en caché, `GET /api` con
respaldo de la última respuesta, y las peticiones que no son GET sin red devuelven un error claro
(nunca se pierden en silencio). Se muestra un aviso visible cuando no hay conexión.
Para probarlo: compilar (`npm run build`), servir `dist/`, instalar y apagar la red en DevTools.
