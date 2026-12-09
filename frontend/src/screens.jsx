import { useState } from 'react';
import { api } from './api.js';
import { dinero, hora } from './format.js';
import { useAccion, useDatos } from './hooks.jsx';

function Vacio({ children }) {
  return <p className="vacio">{children}</p>;
}

function Cargando({ error }) {
  return <p className="vacio">{error ? `${error.message}` : 'Cargando…'}</p>;
}

/* ---------- Mesero: nueva comanda ---------- */
export function NuevaComanda() {
  const { datos: productos, error } = useDatos(api.productos);
  const { ocupado, ejecutar } = useAccion();
  const [mesa, setMesa] = useState('');
  const [carrito, setCarrito] = useState({});

  if (!productos) return <Cargando error={error} />;

  const activos = productos.filter((p) => p.activo);
  const categorias = [...new Set(activos.map((p) => p.categoria))];
  const lineas = activos.filter((p) => carrito[p.id]);
  const total = lineas.reduce((a, p) => a + p.precio * carrito[p.id], 0);

  const cambiar = (id, delta) =>
    setCarrito((c) => {
      const n = (c[id] ?? 0) + delta;
      const { [id]: _quitar, ...resto } = c;
      return n > 0 ? { ...resto, [id]: n } : resto;
    });

  const enviar = async () => {
    const ok = await ejecutar(
      () => api.crearComanda({
        mesa: mesa.trim(),
        items: lineas.map((p) => ({ productoId: p.id, cantidad: carrito[p.id] })),
      }),
      'Comanda enviada a cocina',
    );
    if (ok) { setCarrito({}); setMesa(''); }
  };

  return (
    <div className="dos-col">
      <section>
        {categorias.map((cat) => (
          <div key={cat}>
            <h3 className="categoria">{cat}</h3>
            <div className="grid-productos">
              {activos.filter((p) => p.categoria === cat).map((p) => (
                <button key={p.id} className="producto" onClick={() => cambiar(p.id, 1)}>
                  <span>{p.nombre}</span>
                  <b>{dinero(p.precio)}</b>
                </button>
              ))}
            </div>
          </div>
        ))}
      </section>
      <aside className="panel">
        <h3>Comanda</h3>
        <label>
          Mesa
          <input value={mesa} maxLength={20} onChange={(e) => setMesa(e.target.value)} placeholder="Ej. 4" />
        </label>
        {lineas.length === 0 && <Vacio>Toca un producto para agregarlo.</Vacio>}
        <ul className="lineas">
          {lineas.map((p) => (
            <li key={p.id}>
              <span>{p.nombre}</span>
              <span className="cant">
                <button aria-label={`Quitar ${p.nombre}`} onClick={() => cambiar(p.id, -1)}>−</button>
                {carrito[p.id]}
                <button aria-label={`Agregar ${p.nombre}`} onClick={() => cambiar(p.id, 1)}>+</button>
              </span>
            </li>
          ))}
        </ul>
        <div className="total"><span>Total</span><b>{dinero(total)}</b></div>
        <button className="primario" disabled={ocupado || !mesa.trim() || lineas.length === 0} onClick={enviar}>
          {ocupado ? 'Enviando…' : 'Enviar a cocina'}
        </button>
      </aside>
    </div>
  );
}

function Ticket({ c, children }) {
  return (
    <article className="ticket">
      <header>
        <b>Mesa {c.mesa}</b>
        <small>#{c.id} · {hora(c.createdAt)}</small>
      </header>
      <ul>
        {c.items.map((i) => <li key={i.productoId}>{i.cantidad} × {i.nombre}</li>)}
      </ul>
      {children}
    </article>
  );
}

/* ---------- Cocina ---------- */
const COLUMNAS = [
  { estado: 'pendiente', titulo: 'Pendientes', boton: 'Empezar' },
  { estado: 'preparando', titulo: 'Preparando', boton: 'Marcar lista' },
  { estado: 'lista', titulo: 'Listas', boton: null },
];

export function Cocina() {
  const { datos, error, recargar } = useDatos(api.comandas, 5000);
  const { ocupado, ejecutar } = useAccion();
  if (!datos) return <Cargando error={error} />;

  const avanzar = async (id) => { if (await ejecutar(() => api.avanzar(id))) recargar(); };

  return (
    <div className="tablero">
      {COLUMNAS.map((col) => {
        const items = datos.filter((c) => c.estado === col.estado).reverse();
        return (
          <section key={col.estado}>
            <h3>{col.titulo} <span className="badge">{items.length}</span></h3>
            {items.length === 0 && <Vacio>Sin comandas.</Vacio>}
            {items.map((c) => (
              <Ticket key={c.id} c={c}>
                {col.boton && (
                  <button className="primario" disabled={ocupado} onClick={() => avanzar(c.id)}>{col.boton}</button>
                )}
              </Ticket>
            ))}
          </section>
        );
      })}
    </div>
  );
}

/* ---------- Caja ---------- */
export function Caja() {
  const { datos, error, recargar } = useDatos(api.comandas, 5000);
  const { ocupado, ejecutar } = useAccion();
  if (!datos) return <Cargando error={error} />;

  const listas = datos.filter((c) => c.estado === 'lista').reverse();
  const enCurso = datos.length - listas.length;

  const cobrar = async (id, metodo) => {
    if (await ejecutar(() => api.cobrar(id, metodo), 'Venta registrada')) recargar();
  };

  return (
    <div>
      <p className="nota">{enCurso} comanda(s) aún en preparación.</p>
      {listas.length === 0 && <Vacio>No hay comandas listas para cobrar.</Vacio>}
      <div className="grid-tickets">
        {listas.map((c) => (
          <Ticket key={c.id} c={c}>
            <div className="total"><span>Total</span><b>{dinero(c.total)}</b></div>
            <div className="acciones">
              <button className="primario" disabled={ocupado} onClick={() => cobrar(c.id, 'efectivo')}>Efectivo</button>
              <button disabled={ocupado} onClick={() => cobrar(c.id, 'tarjeta')}>Tarjeta</button>
            </div>
          </Ticket>
        ))}
      </div>
    </div>
  );
}
