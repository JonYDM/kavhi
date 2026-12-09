import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }) {
  const [t, setT] = useState(null);
  const timer = useRef();
  const notificar = useCallback((msg, tipo = 'ok') => {
    clearTimeout(timer.current);
    setT({ msg, tipo });
    timer.current = setTimeout(() => setT(null), 3500);
  }, []);
  return (
    <ToastCtx.Provider value={notificar}>
      {children}
      {t && <div className={`toast toast-${t.tipo}`} role="status">{t.msg}</div>}
    </ToastCtx.Provider>
  );
}

export function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return online;
}

/** Carga datos y los refresca cada `ms` mientras la pestaña está visible. */
export function useDatos(fn, ms = 0) {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState(null);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  const recargar = useCallback(async () => {
    try {
      setDatos(await fnRef.current());
      setError(null);
    } catch (e) {
      setError(e);
    }
  }, []);

  useEffect(() => {
    recargar();
    if (!ms) return undefined;
    const id = setInterval(() => { if (!document.hidden) recargar(); }, ms);
    return () => clearInterval(id);
  }, [recargar, ms]);

  return { datos, error, recargar };
}

/** Envuelve una acción: muestra el error como aviso y evita dobles envíos. */
export function useAccion() {
  const toast = useToast();
  const [ocupado, setOcupado] = useState(false);
  const ejecutar = useCallback(async (fn, mensajeOk) => {
    setOcupado(true);
    try {
      const r = await fn();
      if (mensajeOk) toast(mensajeOk);
      return r ?? true;
    } catch (e) {
      toast(e.message, 'error');
      return false;
    } finally {
      setOcupado(false);
    }
  }, [toast]);
  return { ocupado, ejecutar };
}
