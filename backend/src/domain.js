export const ROLES = Object.freeze({
  SUPERADMIN: 'superadmin',
  ADMIN: 'administrador',
  MESERO: 'mesero',
  COCINA: 'cocina',
  CAJA: 'caja',
});

export const ROLES_LIST = Object.values(ROLES);

// Roles que un administrador puede gestionar (solo el superadmin crea admins).
export const ROLES_GESTIONABLES_POR_ADMIN = [ROLES.MESERO, ROLES.COCINA, ROLES.CAJA];

export const ESTADOS_ACTIVOS = ['pendiente', 'preparando', 'lista'];

/** Estado siguiente que cocina puede asignar; null si ya no se puede avanzar. */
export function siguienteEstado(estado) {
  const i = ESTADOS_ACTIVOS.indexOf(estado);
  if (i === -1 || i === ESTADOS_ACTIVOS.length - 1) return null;
  return ESTADOS_ACTIVOS[i + 1];
}

export function calcularTotal(items) {
  const centavos = items.reduce((acc, it) => acc + Math.round(it.precio * 100) * it.cantidad, 0);
  return centavos / 100;
}

export function inicioDelDia(fecha = new Date()) {
  const d = new Date(fecha);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function calcularMetricas(ventas, comandasActivas) {
  const totalHoy = ventas.reduce((a, v) => a + v.total, 0);
  const porProducto = new Map();
  for (const v of ventas) {
    for (const it of v.items) {
      porProducto.set(it.nombre, (porProducto.get(it.nombre) ?? 0) + it.cantidad);
    }
  }
  const topProductos = [...porProducto.entries()]
    .map(([nombre, cantidad]) => ({ nombre, cantidad }))
    .sort((a, b) => b.cantidad - a.cantidad)
    .slice(0, 5);
  return {
    ventasHoy: ventas.length,
    totalHoy: Math.round(totalHoy * 100) / 100,
    ticketPromedio: ventas.length ? Math.round((totalHoy / ventas.length) * 100) / 100 : 0,
    comandasActivas,
    topProductos,
  };
}
