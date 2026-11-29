// Tarjetas de los planes. Todo su contenido llega de /api/planes (la base de datos que edita la administración).

import { el } from './comun.js';

const externo = (url) => /^https:\/\//.test(url);

export function duracionTexto(dias) {
  if (!dias) return 'Sin vencimiento';
  if (dias % 365 === 0) return dias === 365 ? '1 año' : `${dias / 365} años`;
  if (dias % 30 === 0) return dias === 30 ? '1 mes' : `${dias / 30} meses`;
  return `${dias} días`;
}

export function precioTexto(p) {
  if (p.precio === null || p.precio === undefined) return null;
  const n = new Intl.NumberFormat('es', { maximumFractionDigits: 2 }).format(p.precio);
  return `${n} ${p.moneda}`;
}

const lista = (titulo, items, clase = '') => (items.length
  ? el('div', {}, el('h3', {}, titulo), el('ul', { class: clase }, items.map((t) => el('li', {}, t))))
  : null);

function boton(p, resumen) {
  if (resumen) return el('a', { class: `btn ${p.destacado ? 'btn-gold' : ''}`, href: `/planes#${p.codigo.toLowerCase()}` }, `Conocer ${p.nombre}`);
  const url = p.botonUrl || '/crear-cuenta';
  return el('a', { class: `btn ${p.destacado ? 'btn-gold' : ''}`, href: url, ...(externo(url) ? { target: '_blank', rel: 'noopener noreferrer' } : {}) }, p.botonTexto);
}

export function tarjetaPlan(p, { resumen = false } = {}) {
  const precio = precioTexto(p);
  const bots = p.bots.map((b) => `${b.nombre} (${b.plataforma})`);
  return el('article', { class: `plan${p.destacado ? ' destacado' : ''}`, id: p.codigo.toLowerCase() },
    el('div', { class: 'plan-top' },
      el('span', { class: `plate ${p.codigo.toLowerCase()}` }, p.nombre.toUpperCase()),
      el('div', { class: 'meta' },
        p.modalidad ? el('span', { class: 'tag plain off' }, p.modalidad) : null,
        el('span', { class: 'tag plain off' }, `Duración: ${duracionTexto(p.duracionDias)}`))),
    precio ? el('p', { class: 'price' }, precio) : null,
    p.descripcion ? el('p', { class: 'pitch' }, p.descripcion) : null,
    lista('Beneficios', resumen ? p.beneficios.slice(0, 4) : p.beneficios),
    lista('Herramientas y bots incluidos', bots.length ? bots : ['Sin bots incluidos por ahora']),
    resumen ? null : lista('Características', p.caracteristicas),
    resumen ? null : lista('Limitaciones', p.limitaciones, 'menos'),
    boton(p, resumen),
  );
}

export async function pintarPlanes(contenedor) {
  const resumen = contenedor.dataset.modo === 'resumen';
  let planes = [];
  try {
    const r = await fetch('/api/planes', { credentials: 'same-origin' });
    planes = (await r.json()).planes ?? [];
  } catch { /* se muestra el aviso de abajo */ }
  if (!planes.length) {
    contenedor.replaceChildren(el('p', { class: 'skeleton' }, 'No pudimos cargar los planes. Recarga la página en un momento.'));
    return;
  }
  contenedor.replaceChildren(...planes.map((p) => tarjetaPlan(p, { resumen })));
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}
