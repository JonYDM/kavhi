import { useEffect, useState } from 'react';
import { alNoAutorizado, api, sesion } from './api.js';
import { ETIQUETAS, tabsDe } from './format.js';
import { useAccion, useOnline } from './hooks.jsx';
import { Caja, Cocina, NuevaComanda } from './screens.jsx';
import { Metricas, Productos, Usuarios } from './admin.jsx';

function Login({ onEntrar }) {
  const { ocupado, ejecutar } = useAccion();
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');

  const entrar = async (e) => {
    e.preventDefault();
    const r = await ejecutar(() => api.login(username.trim().toLowerCase(), pin));
    if (r) { sesion.guardar({ token: r.token, usuario: r.usuario }); onEntrar(r.usuario); }
  };

  return (
    <main className="login">
      <form className="panel" onSubmit={entrar}>
        <img src={`${import.meta.env.BASE_URL}icons/icon-192.png`} alt="" width="72" height="72" />
        <h1>Kahvi Lite</h1>
        <p className="nota">Tu cafetería, en buenas manos. ☕ Desplegado con Jenkins</p>
        <label>Usuario
          <input autoFocus autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
        </label>
        <label>PIN (6 dígitos)
          <input type="password" inputMode="numeric" autoComplete="current-password" maxLength={6} pattern="[0-9]{6}" value={pin} onChange={(e) => setPin(e.target.value)} />
        </label>
        <button className="primario" disabled={ocupado || !username || pin.length !== 6}>
          {ocupado ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </main>
  );
}

export default function App() {
  const online = useOnline();
  const [usuario, setUsuario] = useState(() => sesion.leer()?.usuario ?? null);
  const [tab, setTab] = useState(null);

  const salir = () => { sesion.borrar(); setUsuario(null); setTab(null); };
  useEffect(() => { alNoAutorizado(salir); }, []);

  if (!usuario) return <Login onEntrar={setUsuario} />;

  const tabs = tabsDe(usuario.rol);
  const actual = tabs.includes(tab) ? tab : tabs[0];

  return (
    <>
      {!online && <div className="offline" role="alert">Sin conexión. Verás los últimos datos guardados; no se pueden enviar cambios.</div>}
      <header className="barra">
        <strong>☕ Kahvi</strong>
        <span className="quien">{usuario.nombre} · <span className="badge">{usuario.rol}</span></span>
        <button onClick={salir}>Salir</button>
      </header>
      <nav className="tabs" aria-label="Secciones">
        {tabs.map((t) => (
          <button key={t} className={t === actual ? 'activa' : ''} onClick={() => setTab(t)}>{ETIQUETAS[t]}</button>
        ))}
      </nav>
      <main className="contenido">
        {actual === 'comanda' && <NuevaComanda />}
        {actual === 'cocina' && <Cocina />}
        {actual === 'caja' && <Caja />}
        {actual === 'productos' && <Productos />}
        {actual === 'usuarios' && <Usuarios yo={{ id: usuario.id, rol: usuario.rol }} />}
        {actual === 'metricas' && <Metricas />}
      </main>
    </>
  );
}
