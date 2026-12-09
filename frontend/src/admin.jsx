import { useState } from 'react';
import { api } from './api.js';
import { ROLES_CREABLES, dinero } from './format.js';
import { useAccion, useDatos } from './hooks.jsx';

const Cargando = ({ error }) => <p className="vacio">{error ? error.message : 'Cargando…'}</p>;

/* ---------- Productos (CRUD) ---------- */
function FilaProducto({ p, onCambio }) {
  const { ocupado, ejecutar } = useAccion();
  const [f, setF] = useState({ nombre: p.nombre, categoria: p.categoria, precio: String(p.precio) });
  const sucio = f.nombre !== p.nombre || f.categoria !== p.categoria || Number(f.precio) !== p.precio;

  const guardar = async () => {
    if (await ejecutar(() => api.editarProducto(p.id, { ...f, precio: Number(f.precio) }), 'Producto actualizado')) onCambio();
  };
  const alternar = async () => {
    if (await ejecutar(() => api.editarProducto(p.id, { activo: !p.activo }))) onCambio();
  };
  const borrar = async () => {
    if (confirm(`¿Eliminar "${p.nombre}"?`) && await ejecutar(() => api.borrarProducto(p.id), 'Producto eliminado')) onCambio();
  };

  return (
    <tr className={p.activo ? '' : 'inactivo'}>
      <td><input value={f.nombre} aria-label="Nombre" onChange={(e) => setF({ ...f, nombre: e.target.value })} /></td>
      <td><input value={f.categoria} aria-label="Categoría" onChange={(e) => setF({ ...f, categoria: e.target.value })} /></td>
      <td><input type="number" min="0" step="0.5" value={f.precio} aria-label="Precio" onChange={(e) => setF({ ...f, precio: e.target.value })} /></td>
      <td className="acciones">
        <button className="primario" disabled={ocupado || !sucio} onClick={guardar}>Guardar</button>
        <button disabled={ocupado} onClick={alternar}>{p.activo ? 'Ocultar' : 'Mostrar'}</button>
        <button className="peligro" disabled={ocupado} onClick={borrar}>Eliminar</button>
      </td>
    </tr>
  );
}

export function Productos() {
  const { datos, error, recargar } = useDatos(api.productos);
  const { ocupado, ejecutar } = useAccion();
  const [n, setN] = useState({ nombre: '', categoria: '', precio: '' });

  if (!datos) return <Cargando error={error} />;

  const crear = async (e) => {
    e.preventDefault();
    if (await ejecutar(() => api.crearProducto({ ...n, precio: Number(n.precio) }), 'Producto creado')) {
      setN({ nombre: '', categoria: '', precio: '' });
      recargar();
    }
  };

  return (
    <div>
      <form className="form-fila" onSubmit={crear}>
        <input required placeholder="Nombre" value={n.nombre} onChange={(e) => setN({ ...n, nombre: e.target.value })} />
        <input required placeholder="Categoría" value={n.categoria} onChange={(e) => setN({ ...n, categoria: e.target.value })} />
        <input required type="number" min="0" step="0.5" placeholder="Precio" value={n.precio} onChange={(e) => setN({ ...n, precio: e.target.value })} />
        <button className="primario" disabled={ocupado}>Agregar</button>
      </form>
      <div className="tabla-scroll">
        <table>
          <thead><tr><th>Nombre</th><th>Categoría</th><th>Precio</th><th /></tr></thead>
          <tbody>{datos.map((p) => <FilaProducto key={`${p.id}-${p.nombre}-${p.precio}-${p.activo}`} p={p} onCambio={recargar} />)}</tbody>
        </table>
      </div>
    </div>
  );
}

/* ---------- Usuarios (CRUD con jerarquía de roles) ---------- */
export function Usuarios({ yo }) {
  const { datos, error, recargar } = useDatos(api.usuarios);
  const { ocupado, ejecutar } = useAccion();
  const creables = ROLES_CREABLES[yo.rol] ?? [];
  const vacio = { username: '', nombre: '', rol: creables[creables.length > 1 ? 1 : 0] ?? '', pin: '' };
  const [n, setN] = useState(vacio);

  if (!datos) return <Cargando error={error} />;

  const crear = async (e) => {
    e.preventDefault();
    if (await ejecutar(() => api.crearUsuario(n), 'Usuario creado')) { setN(vacio); recargar(); }
  };
  const alternar = async (u) => { if (await ejecutar(() => api.editarUsuario(u.id, { activo: !u.activo }))) recargar(); };
  const cambiarPin = async (u) => {
    const pin = prompt(`Nuevo PIN de 6 dígitos para ${u.username}`);
    if (pin && await ejecutar(() => api.editarUsuario(u.id, { pin }), 'PIN actualizado')) recargar();
  };
  const borrar = async (u) => {
    if (confirm(`¿Eliminar a ${u.username}?`) && await ejecutar(() => api.borrarUsuario(u.id), 'Usuario eliminado')) recargar();
  };
  const puedeTocar = (u) => u.id !== yo.id && (yo.rol === 'superadmin' || creables.includes(u.rol));

  return (
    <div>
      <form className="form-fila" onSubmit={crear}>
        <input required pattern="[a-z0-9_]{3,30}" title="3 a 30 caracteres: minúsculas, números o _" placeholder="usuario" value={n.username} onChange={(e) => setN({ ...n, username: e.target.value })} />
        <input required placeholder="Nombre" value={n.nombre} onChange={(e) => setN({ ...n, nombre: e.target.value })} />
        <select value={n.rol} onChange={(e) => setN({ ...n, rol: e.target.value })}>
          {creables.map((r) => <option key={r}>{r}</option>)}
        </select>
        <input required inputMode="numeric" pattern="[0-9]{6}" title="6 dígitos" placeholder="PIN (6 dígitos)" value={n.pin} onChange={(e) => setN({ ...n, pin: e.target.value })} />
        <button className="primario" disabled={ocupado}>Crear</button>
      </form>
      <div className="tabla-scroll">
        <table>
          <thead><tr><th>Usuario</th><th>Nombre</th><th>Rol</th><th>Estado</th><th /></tr></thead>
          <tbody>
            {datos.map((u) => (
              <tr key={u.id} className={u.activo ? '' : 'inactivo'}>
                <td>{u.username}</td><td>{u.nombre}</td><td><span className="badge">{u.rol}</span></td>
                <td>{u.activo ? 'Activo' : 'Inactivo'}</td>
                <td className="acciones">
                  {puedeTocar(u) && (
                    <>
                      <button disabled={ocupado} onClick={() => cambiarPin(u)}>PIN</button>
                      <button disabled={ocupado} onClick={() => alternar(u)}>{u.activo ? 'Desactivar' : 'Activar'}</button>
                      <button className="peligro" disabled={ocupado} onClick={() => borrar(u)}>Eliminar</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ---------- Métricas ---------- */
export function Metricas() {
  const { datos: m, error } = useDatos(api.metricas, 15000);
  if (!m) return <Cargando error={error} />;
  const max = Math.max(1, ...m.topProductos.map((p) => p.cantidad));
  return (
    <div>
      <div className="kpis">
        <div className="kpi"><small>Ventas hoy</small><b>{m.ventasHoy}</b></div>
        <div className="kpi"><small>Total hoy</small><b>{dinero(m.totalHoy)}</b></div>
        <div className="kpi"><small>Ticket promedio</small><b>{dinero(m.ticketPromedio)}</b></div>
        <div className="kpi"><small>Comandas activas</small><b>{m.comandasActivas}</b></div>
      </div>
      <h3>Más vendidos hoy</h3>
      {m.topProductos.length === 0 && <p className="vacio">Aún no hay ventas hoy.</p>}
      <ul className="barras">
        {m.topProductos.map((p) => (
          <li key={p.nombre}>
            <span>{p.nombre}</span>
            <i style={{ width: `${(p.cantidad / max) * 100}%` }} />
            <b>{p.cantidad}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}
