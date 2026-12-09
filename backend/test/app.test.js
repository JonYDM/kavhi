// Pruebas de la API. Sin TEST_DATABASE_URL usan el repo en memoria (unitarias, rama develop).
// Con TEST_DATABASE_URL corren contra Postgres real (integración, rama test).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app.js';
import { createMemoryRepo } from '../src/repo-memory.js';
import { createPgRepo } from '../src/repo-pg.js';
import { seed } from '../src/seed.js';

const PIN = '123456';
const dbUrl = process.env.TEST_DATABASE_URL;
const repo = dbUrl ? createPgRepo(dbUrl) : createMemoryRepo();
let app;

before(async () => {
  await repo.init();
  app = await buildApp({ repo, jwtSecret: 'x'.repeat(32), loginMaxPorMinuto: 1000 });
});
after(async () => {
  await app.close();
  await repo.close();
});
beforeEach(async () => {
  await repo.reset();
  await seed(repo, { pin: PIN, log: { warn() {} } });
});

const req = (method, url, { token, body } = {}) =>
  app.inject({ method, url, payload: body, headers: token ? { authorization: `Bearer ${token}` } : {} });

async function login(username, pin = PIN) {
  const r = await req('POST', '/api/auth/login', { body: { username, pin } });
  return r.statusCode === 200 ? r.json().token : null;
}

test('login correcto devuelve token y no expone el hash', async () => {
  const r = await req('POST', '/api/auth/login', { body: { username: 'admindemo', pin: PIN } });
  assert.equal(r.statusCode, 200);
  assert.ok(r.json().token);
  assert.equal(r.json().usuario.pinHash, undefined);
});

test('login rechaza PIN incorrecto, usuario inexistente y formato inválido', async () => {
  assert.equal((await req('POST', '/api/auth/login', { body: { username: 'admindemo', pin: '000000' } })).statusCode, 401);
  assert.equal((await req('POST', '/api/auth/login', { body: { username: 'nadie', pin: PIN } })).statusCode, 401);
  assert.equal((await req('POST', '/api/auth/login', { body: { username: 'admindemo', pin: 'abc' } })).statusCode, 400);
});

test('rutas protegidas exigen token', async () => {
  assert.equal((await req('GET', '/api/productos')).statusCode, 401);
  assert.equal((await req('GET', '/api/usuarios')).statusCode, 401);
});

test('un mesero no puede administrar catálogo ni usuarios', async () => {
  const token = await login('meserodemo');
  assert.equal((await req('POST', '/api/productos', { token, body: { nombre: 'X', categoria: 'Y', precio: 1 } })).statusCode, 403);
  assert.equal((await req('GET', '/api/usuarios', { token })).statusCode, 403);
  assert.equal((await req('GET', '/api/metricas', { token })).statusCode, 403);
});

test('el administrador hace CRUD de productos', async () => {
  const token = await login('admindemo');
  const c = await req('POST', '/api/productos', { token, body: { nombre: 'Mocha', categoria: 'Café', precio: 60 } });
  assert.equal(c.statusCode, 201);
  const { id } = c.json();
  const u = await req('PATCH', `/api/productos/${id}`, { token, body: { precio: 65 } });
  assert.equal(u.json().precio, 65);
  assert.equal((await req('DELETE', `/api/productos/${id}`, { token })).statusCode, 204);
  assert.equal((await req('DELETE', `/api/productos/${id}`, { token })).statusCode, 404);
});

test('el administrador no puede crear administradores; el superadmin sí', async () => {
  const body = { username: 'nuevoadmin', nombre: 'Nuevo', rol: 'administrador', pin: '654321' };
  const admin = await login('admindemo');
  assert.equal((await req('POST', '/api/usuarios', { token: admin, body })).statusCode, 403);
  const sa = await login('superadmin');
  assert.equal((await req('POST', '/api/usuarios', { token: sa, body })).statusCode, 201);
  assert.equal((await req('POST', '/api/usuarios', { token: sa, body })).statusCode, 409);
});

test('nadie puede eliminarse a sí mismo', async () => {
  const token = await login('superadmin');
  const lista = (await req('GET', '/api/usuarios', { token })).json();
  const yo = lista.find((u) => u.username === 'superadmin');
  assert.equal((await req('DELETE', `/api/usuarios/${yo.id}`, { token })).statusCode, 400);
});

test('un usuario desactivado no puede iniciar sesión', async () => {
  const admin = await login('admindemo');
  const lista = (await req('GET', '/api/usuarios', { token: admin })).json();
  const mesero = lista.find((u) => u.username === 'meserodemo');
  await req('PATCH', `/api/usuarios/${mesero.id}`, { token: admin, body: { activo: false } });
  assert.equal(await login('meserodemo'), null);
});

test('flujo completo: mesero crea, cocina avanza, caja cobra y las métricas reflejan la venta', async () => {
  const mesero = await login('meserodemo');
  const cocina = await login('cocinademo');
  const caja = await login('cajademo');
  const admin = await login('admindemo');

  const productos = (await req('GET', '/api/productos', { token: mesero })).json();
  const latte = productos.find((p) => p.nombre === 'Latte');
  const espresso = productos.find((p) => p.nombre === 'Espresso');

  const c = await req('POST', '/api/comandas', {
    token: mesero,
    body: { mesa: '4', items: [{ productoId: latte.id, cantidad: 2 }, { productoId: espresso.id, cantidad: 1 }] },
  });
  assert.equal(c.statusCode, 201);
  assert.equal(c.json().total, 145);
  const id = c.json().id;

  // no se puede cobrar antes de tiempo ni por un rol equivocado
  assert.equal((await req('POST', `/api/comandas/${id}/cobrar`, { token: caja, body: { metodo: 'efectivo' } })).statusCode, 409);
  assert.equal((await req('POST', `/api/comandas/${id}/avanzar`, { token: caja })).statusCode, 403);

  assert.equal((await req('POST', `/api/comandas/${id}/avanzar`, { token: cocina })).json().estado, 'preparando');
  assert.equal((await req('POST', `/api/comandas/${id}/avanzar`, { token: cocina })).json().estado, 'lista');
  assert.equal((await req('POST', `/api/comandas/${id}/avanzar`, { token: cocina })).statusCode, 409);

  const venta = await req('POST', `/api/comandas/${id}/cobrar`, { token: caja, body: { metodo: 'tarjeta' } });
  assert.equal(venta.statusCode, 201);
  assert.equal(venta.json().total, 145);

  assert.equal((await req('GET', '/api/comandas', { token: caja })).json().length, 0);

  const m = (await req('GET', '/api/metricas', { token: admin })).json();
  assert.equal(m.ventasHoy, 1);
  assert.equal(m.totalHoy, 145);
  assert.equal(m.topProductos[0].nombre, 'Latte');
});

test('no permite comandas con productos inexistentes o inactivos', async () => {
  const mesero = await login('meserodemo');
  const r = await req('POST', '/api/comandas', { token: mesero, body: { mesa: '1', items: [{ productoId: 9999, cantidad: 1 }] } });
  assert.equal(r.statusCode, 400);
  const vacia = await req('POST', '/api/comandas', { token: mesero, body: { mesa: '1', items: [] } });
  assert.equal(vacia.statusCode, 400);
});

