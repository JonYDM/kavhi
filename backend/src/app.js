import Fastify from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import rateLimit from '@fastify/rate-limit';
import bcrypt from 'bcryptjs';
import {
  ROLES, ROLES_LIST, ROLES_GESTIONABLES_POR_ADMIN,
  siguienteEstado, calcularTotal, inicioDelDia, calcularMetricas,
} from './domain.js';

const { SUPERADMIN, ADMIN, MESERO, COCINA, CAJA } = ROLES;
const BCRYPT_COST = 10;
// Hash falso para igualar tiempos cuando el usuario no existe.
const HASH_FALSO = bcrypt.hashSync('000000', BCRYPT_COST);

const idParams = {
  type: 'object',
  properties: { id: { type: 'integer', minimum: 1 } },
  required: ['id'],
};
const pinSchema = { type: 'string', pattern: '^[0-9]{6}$' };
const nombreSchema = { type: 'string', minLength: 1, maxLength: 60 };

const publico = ({ pinHash, ...u }) => u;

export async function buildApp({
  repo, jwtSecret, corsOrigin = '', logger = false, loginMaxPorMinuto = 10, trustProxy = false,
}) {
  // trustProxy: detrás del proxy inverso la IP real del cliente llega en X-Forwarded-For.
  // Sin esto, el límite de intentos de login contaría a todos los usuarios como una sola IP.
  const app = Fastify({ logger, trustProxy, bodyLimit: 64 * 1024 });

  await app.register(cors, {
    origin: corsOrigin ? corsOrigin.split(',').map((s) => s.trim()) : false,
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  });
  await app.register(jwt, { secret: jwtSecret, sign: { expiresIn: '8h' } });
  await app.register(rateLimit, { global: false });

  /** preHandler: exige sesión y, opcionalmente, uno de los roles dados. */
  const auth = (...roles) => async (req, reply) => {
    try {
      await req.jwtVerify();
    } catch {
      return reply.code(401).send({ error: 'No autenticado' });
    }
    if (roles.length && !roles.includes(req.user.rol)) {
      return reply.code(403).send({ error: 'Sin permiso para esta acción' });
    }
  };
  const soloAdmins = auth(SUPERADMIN, ADMIN);

  app.get('/api/health', async () => ({ ok: true }));

  // ---------- Autenticación
  app.post('/api/auth/login', {
    config: { rateLimit: { max: loginMaxPorMinuto, timeWindow: '1 minute' } },
    schema: {
      body: {
        type: 'object', additionalProperties: false, required: ['username', 'pin'],
        properties: { username: { type: 'string', minLength: 3, maxLength: 30 }, pin: pinSchema },
      },
    },
  }, async (req, reply) => {
    const { username, pin } = req.body;
    const user = await repo.findUserByUsername(username.toLowerCase());
    const ok = await bcrypt.compare(pin, user?.pinHash ?? HASH_FALSO);
    if (!user || !user.activo || !ok) return reply.code(401).send({ error: 'Usuario o PIN incorrectos' });
    const token = app.jwt.sign({ sub: user.id, rol: user.rol, nombre: user.nombre });
    return { token, usuario: publico(user) };
  });

  app.get('/api/me', { preHandler: auth() }, async (req) => ({
    id: req.user.sub, rol: req.user.rol, nombre: req.user.nombre,
  }));

  // ---------- Usuarios (superadmin: todos; administrador: solo personal operativo)
  const puedeGestionar = (actor, rolObjetivo) =>
    actor.rol === SUPERADMIN || ROLES_GESTIONABLES_POR_ADMIN.includes(rolObjetivo);

  app.get('/api/usuarios', { preHandler: soloAdmins }, async () =>
    (await repo.listUsers()).map(publico));

  app.post('/api/usuarios', {
    preHandler: soloAdmins,
    schema: {
      body: {
        type: 'object', additionalProperties: false, required: ['username', 'nombre', 'rol', 'pin'],
        properties: {
          username: { type: 'string', pattern: '^[a-z0-9_]{3,30}$' },
          nombre: nombreSchema,
          rol: { type: 'string', enum: ROLES_LIST },
          pin: pinSchema,
        },
      },
    },
  }, async (req, reply) => {
    const { pin, ...datos } = req.body;
    if (!puedeGestionar(req.user, datos.rol)) {
      return reply.code(403).send({ error: 'No puedes crear usuarios con ese rol' });
    }
    const u = await repo.createUser({ ...datos, pinHash: await bcrypt.hash(pin, BCRYPT_COST) });
    return reply.code(201).send(publico(u));
  });

  app.patch('/api/usuarios/:id', {
    preHandler: soloAdmins,
    schema: {
      params: idParams,
      body: {
        type: 'object', additionalProperties: false, minProperties: 1,
        properties: {
          nombre: nombreSchema,
          rol: { type: 'string', enum: ROLES_LIST },
          pin: pinSchema,
          activo: { type: 'boolean' },
        },
      },
    },
  }, async (req, reply) => {
    const objetivo = await repo.getUser(req.params.id);
    if (!objetivo) return reply.code(404).send({ error: 'Usuario no encontrado' });
    const { pin, ...patch } = req.body;
    if (!puedeGestionar(req.user, objetivo.rol) || (patch.rol && !puedeGestionar(req.user, patch.rol))) {
      return reply.code(403).send({ error: 'No puedes modificar ese usuario' });
    }
    if (objetivo.id === req.user.sub && (patch.activo === false || (patch.rol && patch.rol !== objetivo.rol))) {
      return reply.code(400).send({ error: 'No puedes desactivarte ni cambiar tu propio rol' });
    }
    if (pin) patch.pinHash = await bcrypt.hash(pin, BCRYPT_COST);
    return publico(await repo.updateUser(objetivo.id, patch));
  });

  app.delete('/api/usuarios/:id', { preHandler: soloAdmins, schema: { params: idParams } }, async (req, reply) => {
    const objetivo = await repo.getUser(req.params.id);
    if (!objetivo) return reply.code(404).send({ error: 'Usuario no encontrado' });
    if (objetivo.id === req.user.sub) return reply.code(400).send({ error: 'No puedes eliminarte a ti mismo' });
    if (!puedeGestionar(req.user, objetivo.rol)) return reply.code(403).send({ error: 'No puedes eliminar ese usuario' });
    await repo.deleteUser(objetivo.id);
    return reply.code(204).send();
  });

  // ---------- Productos (catálogo)
  const productoProps = {
    nombre: nombreSchema,
    categoria: { type: 'string', minLength: 1, maxLength: 40 },
    precio: { type: 'number', minimum: 0, maximum: 100000 },
  };

  app.get('/api/productos', { preHandler: auth() }, async () => repo.listProductos());

  app.post('/api/productos', {
    preHandler: soloAdmins,
    schema: {
      body: { type: 'object', additionalProperties: false, required: ['nombre', 'categoria', 'precio'], properties: productoProps },
    },
  }, async (req, reply) => reply.code(201).send(await repo.createProducto(req.body)));

  app.patch('/api/productos/:id', {
    preHandler: soloAdmins,
    schema: {
      params: idParams,
      body: {
        type: 'object', additionalProperties: false, minProperties: 1,
        properties: { ...productoProps, activo: { type: 'boolean' } },
      },
    },
  }, async (req, reply) => {
    const p = await repo.updateProducto(req.params.id, req.body);
    return p ?? reply.code(404).send({ error: 'Producto no encontrado' });
  });

  app.delete('/api/productos/:id', { preHandler: soloAdmins, schema: { params: idParams } }, async (req, reply) => {
    return (await repo.deleteProducto(req.params.id))
      ? reply.code(204).send()
      : reply.code(404).send({ error: 'Producto no encontrado' });
  });

  // ---------- Comandas: Mesero -> Cocina -> Caja
  app.post('/api/comandas', {
    preHandler: auth(MESERO, ADMIN, SUPERADMIN),
    schema: {
      body: {
        type: 'object', additionalProperties: false, required: ['mesa', 'items'],
        properties: {
          mesa: { type: 'string', minLength: 1, maxLength: 20 },
          items: {
            type: 'array', minItems: 1, maxItems: 50,
            items: {
              type: 'object', additionalProperties: false, required: ['productoId', 'cantidad'],
              properties: {
                productoId: { type: 'integer', minimum: 1 },
                cantidad: { type: 'integer', minimum: 1, maximum: 50 },
              },
            },
          },
        },
      },
    },
  }, async (req, reply) => {
    const ids = [...new Set(req.body.items.map((i) => i.productoId))];
    const productos = new Map((await repo.getProductos(ids)).map((p) => [p.id, p]));
    const items = [];
    for (const { productoId, cantidad } of req.body.items) {
      const p = productos.get(productoId);
      if (!p || !p.activo) return reply.code(400).send({ error: `Producto ${productoId} no disponible` });
      items.push({ productoId, nombre: p.nombre, precio: p.precio, cantidad });
    }
    const c = await repo.createComanda({
      mesa: req.body.mesa, meseroId: req.user.sub, items, total: calcularTotal(items),
    });
    return reply.code(201).send(c);
  });

  app.get('/api/comandas', {
    preHandler: auth(),
    schema: { querystring: { type: 'object', properties: { todas: { type: 'boolean' } } } },
  }, async (req) => repo.listComandas({ activas: !req.query.todas }));

  app.post('/api/comandas/:id/avanzar', {
    preHandler: auth(COCINA, ADMIN, SUPERADMIN),
    schema: { params: idParams },
  }, async (req, reply) => {
    const c = await repo.getComanda(req.params.id);
    if (!c) return reply.code(404).send({ error: 'Comanda no encontrada' });
    const sig = siguienteEstado(c.estado);
    if (!sig) return reply.code(409).send({ error: `La comanda ya está en estado "${c.estado}"` });
    return repo.setEstado(c.id, sig);
  });

  app.post('/api/comandas/:id/cobrar', {
    preHandler: auth(CAJA, ADMIN, SUPERADMIN),
    schema: {
      params: idParams,
      body: {
        type: 'object', additionalProperties: false, required: ['metodo'],
        properties: { metodo: { type: 'string', enum: ['efectivo', 'tarjeta'] } },
      },
    },
  }, async (req, reply) => {
    const c = await repo.getComanda(req.params.id);
    if (!c) return reply.code(404).send({ error: 'Comanda no encontrada' });
    if (c.estado !== 'lista') return reply.code(409).send({ error: 'Solo se cobran comandas en estado "lista"' });
    const venta = await repo.createVenta({
      comandaId: c.id, cajeroId: req.user.sub, metodo: req.body.metodo, total: c.total, items: c.items,
    });
    await repo.setEstado(c.id, 'cobrada');
    return reply.code(201).send(venta);
  });

  // ---------- Métricas
  app.get('/api/metricas', { preHandler: soloAdmins }, async () => {
    const [ventas, activas] = await Promise.all([
      repo.listVentas(inicioDelDia()),
      repo.listComandas({ activas: true }),
    ]);
    return calcularMetricas(ventas, activas.length);
  });

  return app;
}

