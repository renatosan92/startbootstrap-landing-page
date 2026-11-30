// Funciones comunes de las páginas: tema claro/oscuro, llamadas a la API, avisos y copiar.

const TEMA = 'tep-tema';

export function iniciarTema() {
  let guardado = null;
  try { guardado = localStorage.getItem(TEMA); } catch { /* sin almacenamiento: queda el tema oscuro */ }
  if (guardado === 'light') document.documentElement.dataset.theme = 'light';
  for (const b of document.querySelectorAll('[data-tema]')) {
    pintarBotonTema(b);
    b.addEventListener('click', () => {
      const claro = document.documentElement.dataset.theme !== 'light';
      if (claro) document.documentElement.dataset.theme = 'light';
      else delete document.documentElement.dataset.theme;
      // Solo se recuerda si aceptó las cookies de preferencias (js/cookies.js).
      if (window.tepPreferencias?.()) try { localStorage.setItem(TEMA, claro ? 'light' : 'dark'); } catch { /* no pasa nada */ }
      document.querySelectorAll('[data-tema]').forEach(pintarBotonTema);
    });
  }
}

function pintarBotonTema(b) {
  const claro = document.documentElement.dataset.theme === 'light';
  b.textContent = claro ? 'Tema oscuro' : 'Tema claro';
  b.setAttribute('aria-pressed', String(claro));
}

export async function api(ruta, { metodo = 'GET', body } = {}) {
  let r;
  try {
    r = await fetch(ruta, {
      method: metodo,
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
    });
  } catch {
    return { ok: false, status: 0, mensaje: 'Sin conexión. Revisa tu internet e inténtalo de nuevo.' };
  }
  let cuerpo = {};
  try { cuerpo = await r.json(); } catch { /* respuesta sin JSON */ }
  return { ...cuerpo, ok: r.ok && cuerpo.ok !== false, status: r.status, mensaje: cuerpo.mensaje ?? 'Algo falló. Inténtalo de nuevo.' };
}

let temporizador;
export function aviso(texto) {
  let t = document.querySelector('.toast');
  if (!t) {
    t = document.createElement('div');
    t.className = 'toast';
    t.setAttribute('role', 'status');
    document.body.append(t);
  }
  t.textContent = texto;
  t.hidden = false;
  clearTimeout(temporizador);
  temporizador = setTimeout(() => { t.hidden = true; }, 2600);
}

export async function copiar(texto, que = 'Copiado') {
  try {
    await navigator.clipboard.writeText(texto);
    aviso(`${que} ✓`);
  } catch {
    aviso('No se pudo copiar. Selecciónalo y cópialo a mano.');
  }
}

// Botón "Mostrar" en los campos de contraseña.
export function iniciarContrasenas() {
  for (const b of document.querySelectorAll('.pass button')) {
    const input = b.parentElement.querySelector('input');
    b.addEventListener('click', () => {
      const ver = input.type === 'password';
      input.type = ver ? 'text' : 'password';
      b.textContent = ver ? 'Ocultar' : 'Mostrar';
      b.setAttribute('aria-pressed', String(ver));
    });
  }
}

export function mostrarError(el, texto) {
  el.textContent = texto;
  el.hidden = !texto;
}

// Deshabilita un botón con un texto de espera y luego devuelve sus nodos originales (así conservan su traducción).
const contenidoOriginal = new WeakMap();
export function ocupado(boton, si, texto) {
  boton.disabled = si;
  if (si) {
    contenidoOriginal.set(boton, [...boton.childNodes]);
    boton.textContent = texto;
  } else if (contenidoOriginal.has(boton)) {
    boton.replaceChildren(...contenidoOriginal.get(boton));
    contenidoOriginal.delete(boton);
  }
}

export function fecha(segundos) {
  if (!segundos) return '—';
  return new Date(segundos * 1000).toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function haceCuanto(segundos) {
  if (!segundos) return 'nunca';
  const d = Math.floor(Date.now() / 1000) - segundos;
  if (d < 90) return 'hace un momento';
  if (d < 3600) return `hace ${Math.round(d / 60)} min`;
  if (d < 86400) return `hace ${Math.round(d / 3600)} h`;
  const dias = Math.round(d / 86400);
  return dias === 1 ? 'ayer' : `hace ${dias} días`;
}

// Crea un elemento con texto seguro (nunca innerHTML con datos del servidor).
export function el(tag, props = {}, ...hijos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
  }
  for (const h of hijos.flat()) if (h !== null && h !== undefined && h !== false) e.append(h.nodeType ? h : String(h));
  return e;
}
