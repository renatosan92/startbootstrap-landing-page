// El pie global (GlobalFooter) aparece una sola vez, al final y con los textos exactos en todas las páginas:
// las públicas, las de cuenta, el panel del alumno, la administración, la 404 y cualquier página nueva de public/.
// Uso: npm test

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { hashContrasena } from '../src/util.js';
import { crearEntorno } from './entorno.mjs';
import { cliente, contador } from './ayuda.mjs';

const { prueba, fin } = contador();
const { env, jwt } = crearEntorno();

const AVISO = 'Aviso de riesgo: el trading conlleva un alto riesgo y puede provocar la pérdida de todo el capital invertido. Los resultados pasados no garantizan resultados futuros. El contenido de Trading en Paz es educativo y no constituye asesoramiento financiero.';
const COPY = '© 2026 Trading en Paz · Fabián Cabrera · YouTube · Instagram · Facebook';
const REDES = {
  YouTube: 'https://www.youtube.com/@Lacabrafabian',
  Instagram: 'https://www.instagram.com/lacabrafabian',
  Facebook: 'https://www.facebook.com/tradingenpazoficial',
};

const texto = (html) => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

function revisarPie(html, pagina) {
  const veces = html.split('data-global-footer>').length - 1;
  assert.equal(veces, 1, `${pagina}: el pie aparece ${veces} veces`);
  const inicio = html.indexOf('<footer class="tep-pie"');
  const fin = html.indexOf('</footer>', inicio) + '</footer>'.length;
  const pie = html.slice(inicio, fin);
  const [aviso, copy] = [...pie.matchAll(/<p[^>]*>(.*?)<\/p>/gs)].map((m) => texto(m[1]));
  assert.equal(aviso, AVISO, `${pagina}: aviso de riesgo`);
  assert.equal(copy, COPY, `${pagina}: copyright y redes`);
  assert.ok(pie.indexOf('Aviso de riesgo') < pie.indexOf('©'), `${pagina}: el aviso va antes del copyright`);
  for (const [nombre, url] of Object.entries(REDES)) {
    assert.ok(pie.includes(`<a href="${url}" target="_blank" rel="noopener noreferrer">${nombre}</a>`), `${pagina}: enlace de ${nombre}`);
  }
  assert.match(html.slice(fin), /^\s*<\/body>/, `${pagina}: el pie es lo último del body`);
  assert.ok(html.indexOf('/css/pie.css') < html.indexOf('</head>'), `${pagina}: hoja del pie en el head`);
  assert.equal(html.split('/js/cookies.js').length - 1, 1, `${pagina}: el aviso de cookies se carga una vez`);
  assert.ok(html.indexOf('/js/cookies.js') < html.indexOf('</head>') && pie.includes('data-cookies'), `${pagina}: aviso de cookies y enlace a sus preferencias`);
}

// Sesión de alumno para ver /panel.
const { hash, sal } = await hashContrasena('contrasena-de-prueba');
env.DB.raw.prepare(`INSERT INTO alumnos (uid, correo, nombre, estado, verificado, pass_hash, pass_sal, creado, actualizado)
  VALUES ('TEP-0000000001', 'pie@tep.test', 'Pie', 'ACTIVA', 1, ?, ?, 1, 1)`).run(hash, sal);
const alumno = cliente(env);
await alumno.llamar('/api/entrar', { metodo: 'POST', body: { correo: 'pie@tep.test', contrasena: 'contrasena-de-prueba' } });
const anonimo = cliente(env);
const ADMIN = jwt('admin@tep.test');

// Todas las páginas HTML de public/ (también las que se añadan en el futuro) y la 404.
const paginas = readdirSync(new URL('../public/', import.meta.url)).filter((f) => f.endsWith('.html')).map((f) => (f === 'index.html' ? '/' : `/${f.replace(/\.html$/, '')}`));
const REQUERIDAS = ['/', '/planes', '/crear-cuenta', '/recuperar', '/restablecer', '/verificar', '/panel', '/admin', '/presentacion', '/404'];

await prueba('están todas las páginas que exige la especificación', async () => {
  for (const p of REQUERIDAS) assert.ok(paginas.includes(p), `falta ${p}`);
});

await prueba('el pie global está en todas las páginas, una vez, al final y con los textos exactos', async () => {
  for (const p of paginas) {
    const quien = p === '/panel' ? alumno : anonimo;
    const r = await quien.llamar(p, p === '/admin' ? { admin: ADMIN } : {});
    assert.equal(r.status, 200, `${p} responde ${r.status}`);
    revisarPie(r.texto, p);
  }
});

await prueba('una ruta que no existe muestra la página 404 con el pie', async () => {
  const r = await anonimo.llamar('/no-existe-esta-pagina');
  assert.equal(r.status, 404);
  revisarPie(r.texto, '/no-existe-esta-pagina');
});

await prueba('las páginas con sesión llevan el pie aunque redirijan o cambien de vista', async () => {
  const r = await alumno.llamar('/panel');
  assert.match(r.texto, /data-vista="inicio"/);
  revisarPie(r.texto, '/panel');
});

await prueba('ninguna página copia el pie a mano: el texto vive solo en src/pie.js', async () => {
  for (const f of readdirSync(new URL('../public/', import.meta.url)).filter((x) => x.endsWith('.html'))) {
    const html = readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');
    assert.ok(!html.includes('Aviso de riesgo') && !html.includes('<footer'), `${f} trae su propio pie`);
  }
});

fin();
