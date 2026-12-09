import { ESTADOS_ACTIVOS } from './domain.js';

const conflicto = (msg) => Object.assign(new Error(msg), { statusCode: 409 });

/** Repositorio en memoria: para desarrollo sin BD y pruebas unitarias. */
export function createMemoryRepo() {
  let s;
  const reset = () => {
    s = { usuarios: [], productos: [], comandas: [], ventas: [], seq: { u: 0, p: 0, c: 0, v: 0 } };
  };
  reset();
  const now = () => new Date().toISOString();

  return {
    async init() {},
    async close() {},
    async reset() { reset(); },

    // --- usuarios
    async findUserByUsername(username) {
      return s.usuarios.find((u) => u.username === username) ?? null;
    },
    async getUser(id) { return s.usuarios.find((u) => u.id === id) ?? null; },
    async listUsers() { return [...s.usuarios]; },
    async createUser(data) {
      if (s.usuarios.some((u) => u.username === data.username)) throw conflicto('El usuario ya existe');
      const u = { id: ++s.seq.u, activo: true, ...data };
      s.usuarios.push(u);
      return u;
    },
    async updateUser(id, patch) {
      const u = s.usuarios.find((x) => x.id === id);
      if (!u) return null;
      Object.assign(u, patch);
      return u;
    },
    async deleteUser(id) {
      const i = s.usuarios.findIndex((u) => u.id === id);
      if (i === -1) return false;
      s.usuarios.splice(i, 1);
      return true;
    },

    // --- productos
    async listProductos() { return [...s.productos]; },
    async getProductos(ids) { return s.productos.filter((p) => ids.includes(p.id)); },
    async createProducto(data) {
      const p = { id: ++s.seq.p, activo: true, ...data };
      s.productos.push(p);
      return p;
    },
    async updateProducto(id, patch) {
      const p = s.productos.find((x) => x.id === id);
      if (!p) return null;
      Object.assign(p, patch);
      return p;
    },
    async deleteProducto(id) {
      const i = s.productos.findIndex((p) => p.id === id);
      if (i === -1) return false;
      s.productos.splice(i, 1);
      return true;
    },

    // --- comandas
    async createComanda(data) {
      const c = { id: ++s.seq.c, estado: 'pendiente', createdAt: now(), updatedAt: now(), ...data };
      s.comandas.push(c);
      return c;
    },
    async listComandas({ activas }) {
      return s.comandas
        .filter((c) => !activas || ESTADOS_ACTIVOS.includes(c.estado))
        .sort((a, b) => b.id - a.id)
        .slice(0, 100);
    },
    async getComanda(id) { return s.comandas.find((c) => c.id === id) ?? null; },
    async setEstado(id, estado) {
      const c = s.comandas.find((x) => x.id === id);
      if (!c) return null;
      c.estado = estado;
      c.updatedAt = now();
      return c;
    },

    // --- ventas
    async createVenta(data) {
      const v = { id: ++s.seq.v, createdAt: now(), ...data };
      s.ventas.push(v);
      return v;
    },
    async listVentas(desde) {
      return s.ventas.filter((v) => new Date(v.createdAt) >= desde);
    },
  };
}
