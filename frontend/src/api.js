const BASE = `${import.meta.env.BASE_URL}api`;
const CLAVE = 'kahvi.sesion';

export class ApiError extends Error {
  constructor(message, { status = 0, offline = false } = {}) {
    super(message);
    this.status = status;
    this.offline = offline;
  }
}

export const sesion = {
  leer() {
    try { return JSON.parse(localStorage.getItem(CLAVE)); } catch { return null; }
  },
  guardar(s) { localStorage.setItem(CLAVE, JSON.stringify(s)); },
  borrar() {
    localStorage.removeItem(CLAVE);
    // Evita que otro usuario vea datos en caché de la sesión anterior.
    if ('caches' in globalThis) caches.keys().then((ks) => ks.filter((k) => k.startsWith('kahvi-api-')).forEach((k) => caches.delete(k)));
  },
};

let onNoAutorizado = () => {};
export const alNoAutorizado = (fn) => { onNoAutorizado = fn; };

async function request(method, path, body) {
  if (method !== 'GET' && navigator.onLine === false) {
    throw new ApiError('Sin conexión: la acción no se envió.', { offline: true });
  }
  const headers = {};
  const s = sesion.leer();
  if (s?.token) headers.Authorization = `Bearer ${s.token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let res;
  try {
    res = await fetch(`${BASE}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError('No se pudo conectar con el servidor.', { offline: true });
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && path !== '/auth/login') onNoAutorizado();
    throw new ApiError(data.error || data.message || 'Error inesperado', { status: res.status, offline: !!data.offline });
  }
  return data;
}

export const api = {
  login: (username, pin) => request('POST', '/auth/login', { username, pin }),
  productos: () => request('GET', '/productos'),
  crearProducto: (p) => request('POST', '/productos', p),
  editarProducto: (id, p) => request('PATCH', `/productos/${id}`, p),
  borrarProducto: (id) => request('DELETE', `/productos/${id}`),
  usuarios: () => request('GET', '/usuarios'),
  crearUsuario: (u) => request('POST', '/usuarios', u),
  editarUsuario: (id, u) => request('PATCH', `/usuarios/${id}`, u),
  borrarUsuario: (id) => request('DELETE', `/usuarios/${id}`),
  comandas: () => request('GET', '/comandas'),
  crearComanda: (c) => request('POST', '/comandas', c),
  avanzar: (id) => request('POST', `/comandas/${id}/avanzar`),
  cobrar: (id, metodo) => request('POST', `/comandas/${id}/cobrar`, { metodo }),
  metricas: () => request('GET', '/metricas'),
};
