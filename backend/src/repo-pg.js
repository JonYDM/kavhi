import postgres from 'postgres';

const MIGRACION = `
CREATE TABLE IF NOT EXISTS usuarios (
  id         SERIAL PRIMARY KEY,
  username   TEXT UNIQUE NOT NULL,
  nombre     TEXT NOT NULL,
  rol        TEXT NOT NULL,
  pin_hash   TEXT NOT NULL,
  activo     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS productos (
  id        SERIAL PRIMARY KEY,
  nombre    TEXT NOT NULL,
  categoria TEXT NOT NULL,
  precio    NUMERIC(10,2) NOT NULL CHECK (precio >= 0),
  activo    BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE TABLE IF NOT EXISTS comandas (
  id         SERIAL PRIMARY KEY,
  mesa       TEXT NOT NULL,
  mesero_id  INT REFERENCES usuarios(id) ON DELETE SET NULL,
  estado     TEXT NOT NULL DEFAULT 'pendiente',
  items      JSONB NOT NULL,
  total      NUMERIC(10,2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_comandas_estado ON comandas(estado);
CREATE TABLE IF NOT EXISTS ventas (
  id         SERIAL PRIMARY KEY,
  comanda_id INT REFERENCES comandas(id) ON DELETE SET NULL,
  cajero_id  INT REFERENCES usuarios(id) ON DELETE SET NULL,
  metodo     TEXT NOT NULL,
  total      NUMERIC(10,2) NOT NULL,
  items      JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ventas_fecha ON ventas(created_at);
`;

const iso = (d) => (d instanceof Date ? d.toISOString() : d);

const mUser = (r) => r && {
  id: r.id, username: r.username, nombre: r.nombre, rol: r.rol, activo: r.activo, pinHash: r.pin_hash,
};
const mProducto = (r) => r && {
  id: r.id, nombre: r.nombre, categoria: r.categoria, precio: Number(r.precio), activo: r.activo,
};
const mComanda = (r) => r && {
  id: r.id, mesa: r.mesa, meseroId: r.mesero_id, estado: r.estado, items: r.items,
  total: Number(r.total), createdAt: iso(r.created_at), updatedAt: iso(r.updated_at),
};
const mVenta = (r) => r && {
  id: r.id, comandaId: r.comanda_id, cajeroId: r.cajero_id, metodo: r.metodo,
  total: Number(r.total), items: r.items, createdAt: iso(r.created_at),
};

const COLS_USER = { nombre: 'nombre', rol: 'rol', pinHash: 'pin_hash', activo: 'activo' };
const COLS_PRODUCTO = { nombre: 'nombre', categoria: 'categoria', precio: 'precio', activo: 'activo' };

function aColumnas(patch, permitidas) {
  const out = {};
  for (const [k, col] of Object.entries(permitidas)) if (patch[k] !== undefined) out[col] = patch[k];
  return out;
}

function mapError(e) {
  if (e?.code === '23505') return Object.assign(new Error('Registro duplicado'), { statusCode: 409 });
  return e;
}

export function createPgRepo(url) {
  // Pool pequeño: la instancia comparte RAM con otras apps.
  const sql = postgres(url, { max: 3, idle_timeout: 20, onnotice: () => {} });
  const run = async (fn) => { try { return await fn(); } catch (e) { throw mapError(e); } };

  return {
    async init() { await sql.unsafe(MIGRACION); },
    async close() { await sql.end({ timeout: 5 }); },
    async reset() {
      await sql`TRUNCATE ventas, comandas, productos, usuarios RESTART IDENTITY CASCADE`;
    },

    // --- usuarios
    async findUserByUsername(username) {
      const [r] = await sql`SELECT * FROM usuarios WHERE username = ${username}`;
      return mUser(r) ?? null;
    },
    async getUser(id) {
      const [r] = await sql`SELECT * FROM usuarios WHERE id = ${id}`;
      return mUser(r) ?? null;
    },
    async listUsers() {
      return (await sql`SELECT * FROM usuarios ORDER BY id`).map(mUser);
    },
    createUser: (d) => run(async () => {
      const [r] = await sql`
        INSERT INTO usuarios (username, nombre, rol, pin_hash)
        VALUES (${d.username}, ${d.nombre}, ${d.rol}, ${d.pinHash}) RETURNING *`;
      return mUser(r);
    }),
    async updateUser(id, patch) {
      const cols = aColumnas(patch, COLS_USER);
      if (!Object.keys(cols).length) return this.getUser(id);
      const [r] = await sql`UPDATE usuarios SET ${sql(cols)} WHERE id = ${id} RETURNING *`;
      return mUser(r) ?? null;
    },
    async deleteUser(id) {
      const r = await sql`DELETE FROM usuarios WHERE id = ${id}`;
      return r.count > 0;
    },

    // --- productos
    async listProductos() {
      return (await sql`SELECT * FROM productos ORDER BY categoria, nombre`).map(mProducto);
    },
    async getProductos(ids) {
      if (!ids.length) return [];
      return (await sql`SELECT * FROM productos WHERE id IN ${sql(ids)}`).map(mProducto);
    },
    async createProducto(d) {
      const [r] = await sql`
        INSERT INTO productos (nombre, categoria, precio)
        VALUES (${d.nombre}, ${d.categoria}, ${d.precio}) RETURNING *`;
      return mProducto(r);
    },
    async updateProducto(id, patch) {
      const cols = aColumnas(patch, COLS_PRODUCTO);
      if (!Object.keys(cols).length) {
        const [r] = await sql`SELECT * FROM productos WHERE id = ${id}`;
        return mProducto(r) ?? null;
      }
      const [r] = await sql`UPDATE productos SET ${sql(cols)} WHERE id = ${id} RETURNING *`;
      return mProducto(r) ?? null;
    },
    async deleteProducto(id) {
      const r = await sql`DELETE FROM productos WHERE id = ${id}`;
      return r.count > 0;
    },

    // --- comandas
    async createComanda(d) {
      const [r] = await sql`
        INSERT INTO comandas (mesa, mesero_id, items, total)
        VALUES (${d.mesa}, ${d.meseroId}, ${sql.json(d.items)}, ${d.total}) RETURNING *`;
      return mComanda(r);
    },
    async listComandas({ activas }) {
      const rows = activas
        ? await sql`SELECT * FROM comandas WHERE estado <> 'cobrada' ORDER BY id DESC LIMIT 100`
        : await sql`SELECT * FROM comandas ORDER BY id DESC LIMIT 100`;
      return rows.map(mComanda);
    },
    async getComanda(id) {
      const [r] = await sql`SELECT * FROM comandas WHERE id = ${id}`;
      return mComanda(r) ?? null;
    },
    async setEstado(id, estado) {
      const [r] = await sql`
        UPDATE comandas SET estado = ${estado}, updated_at = now() WHERE id = ${id} RETURNING *`;
      return mComanda(r) ?? null;
    },

    // --- ventas
    async createVenta(d) {
      const [r] = await sql`
        INSERT INTO ventas (comanda_id, cajero_id, metodo, total, items)
        VALUES (${d.comandaId}, ${d.cajeroId}, ${d.metodo}, ${d.total}, ${sql.json(d.items)}) RETURNING *`;
      return mVenta(r);
    },
    async listVentas(desde) {
      return (await sql`SELECT * FROM ventas WHERE created_at >= ${desde} ORDER BY id`).map(mVenta);
    },
  };
}
