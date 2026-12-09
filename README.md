# Kahvi Lite ☕

POS ligero para cafeterías: **Mesero → Cocina → Caja**, catálogo, usuarios por rol y métricas del día.
Versión reducida de Kahvi pensada para compartir una instancia EC2 con las demás apps del equipo.

## Stack y consumo real

| Pieza | Tecnología | RAM medida |
|---|---|---|
| Backend | Node 22 + Fastify + `postgres` | **~27 MB** (límite 128 MB) |
| Frontend | React 19 + Vite, servido por `nginx:alpine` | **~10 MB** (límite 24 MB) |
| Base de datos | `shared-postgres` de la EC2 (una BD y un usuario por ambiente) | compartido |

## Estructura (monorepo)

```
backend/                    API REST (Fastify) + pruebas (node:test) + Dockerfile multi-etapa
frontend/                   SPA React + PWA (manifest y service worker propios) + pruebas (vitest) + Dockerfile
scripts/preparar-red-y-bd.sh  Crea la red del ambiente y su BD/usuario en shared-postgres (idempotente)
infra/proxy/kahvi.conf      Rutas de Kahvi para el proxy inverso compartido (edge-proxy)
docker-compose.yml          Un ambiente (test o prod), sin puertos publicados
Jenkinsfile                 Pipeline de los jobs kahvi-test y kahvi-prod
.env.test.example           Variables del ambiente test  (Secret file kahvi-env-test)
.env.prod.example           Variables del ambiente prod  (Secret file kahvi-env-prod)
```

## Arquitectura en la EC2

La infraestructura compartida (`edge-proxy`, `edge-certbot`, `shared-mysql`, `shared-postgres`) vive en `~/infra`
y se levanta una sola vez. Kahvi solo aporta sus contenedores y su archivo de rutas.

| URL | Contenedor |
|---|---|
| `https://DOMINIO/kahvi/` | `kahvi-prod-front` |
| `https://DOMINIO/kahvi-api/` | `kahvi-prod-back` (llega como `/api/...`) |
| `https://DOMINIO/kahvi-test/` | `kahvi-test-front` |
| `https://DOMINIO/kahvi-test-api/` | `kahvi-test-back` |

- Cada ambiente tiene su red `kahvi-<ambiente>-net`, a la que solo se conectan sus contenedores, `edge-proxy` y
  `shared-postgres`. Test y prod no se ven entre sí ni ven a otros proyectos.
- Cada ambiente tiene su propia base, usuario y contraseña en Postgres, y su propio JWT_SECRET.
- Ningún contenedor de Kahvi publica puertos en el host.

## Roles

| Rol | Puede |
|---|---|
| `superadmin` | Todo, incluido crear administradores y CRUD de usuarios/productos |
| `administrador` | CRUD de productos y de personal operativo, métricas, y operar cualquier estación |
| `mesero` | Crear comandas |
| `cocina` | Avanzar comandas (pendiente → preparando → lista) |
| `caja` | Cobrar comandas listas (genera la venta) |

Login con usuario + PIN de 6 dígitos (bcrypt, JWT de 8 h, 10 intentos/min por IP).

Con `SEED_DEMO=true` y la BD vacía se crean `superadmin`, `admindemo`, `meserodemo`, `cocinademo` y `cajademo`
(todos con PIN = `SEED_PIN`) y 7 productos de ejemplo.

## Desarrollo local

```bash
# Backend (sin DATABASE_URL usa memoria)
cd backend && npm install && SEED_PIN=123456 npm run dev      # http://localhost:3000
# Frontend (Vite redirige /api al backend)
cd frontend && npm install && npm run dev                      # http://localhost:5173
```

## Pruebas

```bash
cd backend  && npm test                                        # unitarias (repo en memoria)
cd backend  && TEST_DATABASE_URL=postgres://... npm test       # integración (Postgres real; VACÍA las tablas)
cd frontend && npm test
```

## Flujo de ramas

`main` (solo subida inicial) → `develop` (trabajo + pruebas unitarias) → PR → `test`
(pruebas de integración + despliegue de test) → PR → `prod` (despliegue de prod).

## Despliegue (una sola vez por EC2)

1. **Rutas del proxy**: copiar `infra/proxy/kahvi.conf` a `~/infra/proxy/apps/kahvi.conf` y recargar:
   `docker exec edge-proxy nginx -t && docker exec edge-proxy nginx -s reload`.
2. **Credenciales en Jenkins** (tipo *Secret file*): `kahvi-env-test` y `kahvi-env-prod`, a partir de
   `.env.test.example` y `.env.prod.example` con valores reales.
3. **Jobs** (tipo *Pipeline*, *Pipeline script from SCM*, repo `https://github.com/JonYDM/kavhi.git`, script `Jenkinsfile`):
   - `kahvi-test` → rama `*/test`
   - `kahvi-prod` → rama `*/prod`
   - Marcar *GitHub hook trigger for GITScm polling*. Webhook en GitHub: `http://IP_EC2:8080/github-webhook/`.

Cada build: pruebas unitarias → pruebas del frontend → (solo test) integración con un Postgres efímero →
red y BD → `docker compose up --wait` → smoke test por `https://127.0.0.1/<ruta>` a través de `edge-proxy`.

## Seguridad

- Mismo origen para frontend y API (rutas del proxy): no hace falta CORS.
- Backend y BD sin puertos publicados; solo `edge-proxy` expone 80/443.
- Secretos fuera del repo (Jenkins Credentials); `JWT_SECRET` ≥ 32 caracteres obligatorio.
- Validación de esquema en todas las entradas, rate-limit en login por IP real (`trustProxy`), jerarquía de roles.
- Las pruebas de integración usan un Postgres desechable, nunca la base del ambiente.

## PWA

Instalable (`manifest.webmanifest` + iconos) y con modo offline: shell y assets en caché, `GET` de la API con
respaldo de la última respuesta y las peticiones que no son GET sin red devuelven un error claro.
Se muestra un aviso visible sin conexión. Las cachés de test y prod están separadas aunque compartan dominio.
