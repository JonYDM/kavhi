import { randomInt } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { ROLES } from './domain.js';

const USUARIOS_DEMO = [
  { username: 'superadmin', nombre: 'Super Admin', rol: ROLES.SUPERADMIN },
  { username: 'admindemo', nombre: 'Admin Demo', rol: ROLES.ADMIN },
  { username: 'meserodemo', nombre: 'Mesero Demo', rol: ROLES.MESERO },
  { username: 'cocinademo', nombre: 'Cocina Demo', rol: ROLES.COCINA },
  { username: 'cajademo', nombre: 'Caja Demo', rol: ROLES.CAJA },
];

const PRODUCTOS_DEMO = [
  { nombre: 'Espresso', categoria: 'Café', precio: 35 },
  { nombre: 'Americano', categoria: 'Café', precio: 40 },
  { nombre: 'Latte', categoria: 'Café', precio: 55 },
  { nombre: 'Capuchino', categoria: 'Café', precio: 55 },
  { nombre: 'Té chai', categoria: 'Bebidas', precio: 50 },
  { nombre: 'Croissant', categoria: 'Panadería', precio: 45 },
  { nombre: 'Pan de elote', categoria: 'Panadería', precio: 40 },
];

/**
 * Crea usuarios y catálogo de ejemplo solo si la BD está vacía.
 * El PIN sale de SEED_PIN; si no se define, se genera uno aleatorio y se registra en el log.
 */
export async function seed(repo, { pin, log = console } = {}) {
  if ((await repo.listUsers()).length > 0) return false;
  const pinFinal = pin || String(randomInt(0, 1_000_000)).padStart(6, '0');
  if (!pin) log.warn(`SEED_PIN no definido. PIN generado para los usuarios demo: ${pinFinal}`);
  const pinHash = await bcrypt.hash(pinFinal, 10);
  for (const u of USUARIOS_DEMO) await repo.createUser({ ...u, pinHash });
  for (const p of PRODUCTOS_DEMO) await repo.createProducto(p);
  return true;
}
