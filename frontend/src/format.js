const moneda = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

export const dinero = (n) => moneda.format(n ?? 0);

export const hora = (iso) =>
  new Date(iso).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });

/** Tabs visibles por rol. Administrador y superadmin ven todo. */
export const TABS = {
  mesero: ['comanda', 'cocina'],
  cocina: ['cocina'],
  caja: ['caja'],
  administrador: ['comanda', 'cocina', 'caja', 'productos', 'usuarios', 'metricas'],
  superadmin: ['comanda', 'cocina', 'caja', 'productos', 'usuarios', 'metricas'],
};

export const ETIQUETAS = {
  comanda: 'Nueva comanda',
  cocina: 'Cocina',
  caja: 'Caja',
  productos: 'Productos',
  usuarios: 'Usuarios',
  metricas: 'Métricas',
};

export const ROLES_CREABLES = {
  superadmin: ['administrador', 'mesero', 'cocina', 'caja', 'superadmin'],
  administrador: ['mesero', 'cocina', 'caja'],
};

export const tabsDe = (rol) => TABS[rol] ?? [];
