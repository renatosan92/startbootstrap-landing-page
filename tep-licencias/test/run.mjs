// Pruebas del Worker sin Cloudflare: D1 se simula con node:sqlite y los archivos con public/.
// Uso: npm test   (Node 22.5 o posterior)

import { createVerify } from 'node:crypto';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { crearEntorno } from './entorno.mjs';

const { env, rsa, jwt } = crearEntorno();

// Descargas de prueba en memoria, en lugar de public/descargas/.
const DESCARGAS = {
  '/descargas/lista.json': JSON.stringify([
    { archivo: 'AlgoTEP.ex5', nombre: 'AlgoTEP 1.06', tipo: 'ea' },
    { archivo: 'AlgoTEP_M5_FONDEO_01.set', nombre: 'Fondeo 01', tipo: 'set', detalle: 'XAUUSD M5 | Fondeo' },
    { archivo: '../wrangler.toml', nombre: 'malo', tipo: 'set' },
  ]),
  '/descargas/AlgoTEP.ex5': 'EX5-BINARIO',
  '/descargas/AlgoTEP_M5_FONDEO_01.set': '; AlgoTEP M5 Fondeo 01\r\nPerfil=1\r\n',
  '/descargas/oculto.set': 'LicenseKey=\r\n',
};
const assetsReales = env.ASSETS;
env.ASSETS = { fetch: async (req) => {
  const p = new URL(req.url).pathname;
  if (p.startsWith('/descargas/')) return p in DESCARGAS ? new Response(DESCARGAS[p]) : new Response('No existe', { status: 404 });
  return assetsReales.fetch(req);
} };

const ORIGEN = 'https://tradingenpaz.com';
let cookie = '';
async function llamar(ruta, { metodo = 'GET', body, admin, origen = ORIGEN, sinCookie = false } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (metodo === 'POST' && origen) headers.origin = origen;
  if (cookie && !sinCookie) headers.cookie = cookie;
  if (admin) headers['cf-access-jwt-assertion'] = admin;
  const r = await worker.fetch(new Request(`${ORIGEN}${ruta}`, { method: metodo, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' }), env);
  const sc = r.headers.get('set-cookie');
  if (sc) cookie = sc.split(';')[0];
  const tipo = r.headers.get('content-type') ?? '';
  return { status: r.status, data: tipo.includes('json') ? await r.json() : null, headers: r.headers };
}

let pasadas = 0;
async function prueba(nombre, fn) {
  await fn();
  pasadas++;
  console.log(`ok - ${nombre}`);
}

const ADMIN = jwt('admin@tep.test');
let codigo, alumnoId, clave;

await prueba('admin sin Access recibe 403', async () => {
  assert.equal((await llamar('/api/admin/alumnos')).status, 403);
  assert.equal((await llamar('/api/admin/alumnos', { admin: jwt('otro@tep.test') })).status, 403);
  assert.equal((await llamar('/api/admin/alumnos', { admin: jwt('admin@tep.test', 'otra-aud') })).status, 403);
});

await prueba('admin da de alta por lista', async () => {
  const r = await llamar('/api/admin/alumnos/lote', { metodo: 'POST', admin: ADMIN, body: { texto: 'ana@tep.test, Ana, elite\nluis@tep.test;Luis;GOAT\nmal-correo, X, ELITE\nana@tep.test, Ana, ELITE' } });
  assert.equal(r.status, 200);
  const [ana, luis, mal, rep] = r.data.resultados;
  assert.ok(ana.ok && luis.ok && !mal.ok && !rep.ok);
  assert.match(ana.codigo, /^[A-Z2-9]{8}$/);
  codigo = ana.codigo; alumnoId = ana.id;
});

await prueba('el panel sin sesión redirige a la portada, donde está el inicio de sesión', async () => {
  const r = await llamar('/panel');
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), `${ORIGEN}/`);
});

await prueba('crear cuenta exige el código de alta', async () => {
  let r = await llamar('/api/crear-cuenta', { metodo: 'POST', body: { correo: 'ana@tep.test', codigo: 'XXXXXXXX', contrasena: 'contrasena-larga' } });
  assert.equal(r.data.codigo, 'CODIGO');
  r = await llamar('/api/crear-cuenta', { metodo: 'POST', body: { correo: 'ana@tep.test', codigo, contrasena: 'corta' } });
  assert.equal(r.data.codigo, 'CONTRASENA');
  r = await llamar('/api/crear-cuenta', { metodo: 'POST', body: { correo: 'ANA@tep.test ', codigo: codigo.toLowerCase(), contrasena: 'contrasena-larga' } });
  assert.equal(r.status, 200);
  assert.match(cookie, /^tep_sesion=[a-f0-9]{64}$/);
  r = await llamar('/api/crear-cuenta', { metodo: 'POST', body: { correo: 'ana@tep.test', codigo, contrasena: 'otra-contrasena' } });
  assert.equal(r.data.codigo, 'CODIGO', 'el código sirve una sola vez');
});

await prueba('POST sin el origen de la web se rechaza', async () => {
  const r = await llamar('/api/salir', { metodo: 'POST', origen: 'https://malo.example' });
  assert.equal(r.status, 403);
});

await prueba('el panel muestra la licencia', async () => {
  const r = await llamar('/api/yo');
  assert.equal(r.status, 200);
  const l = r.data.licencia;
  assert.equal(l.plan, 'ELITE'); assert.equal(l.maxCuentas, 1); assert.equal(l.cuentas.length, 0);
  assert.match(l.clave, /^TEP-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  clave = l.clave;
  assert.equal((await llamar('/panel')).status, 200);
});

await prueba('salir y entrar con contraseña; errores no dicen si el correo existe', async () => {
  await llamar('/api/salir', { metodo: 'POST', body: {} });
  assert.equal((await llamar('/api/yo')).status, 401);
  cookie = '';
  const a = await llamar('/api/entrar', { metodo: 'POST', body: { correo: 'ana@tep.test', contrasena: 'mala-contrasena' } });
  const b = await llamar('/api/entrar', { metodo: 'POST', body: { correo: 'nadie@tep.test', contrasena: 'mala-contrasena' } });
  assert.equal(a.data.mensaje, b.data.mensaje);
  const r = await llamar('/api/entrar', { metodo: 'POST', body: { correo: 'ana@tep.test', contrasena: 'contrasena-larga' } });
  assert.equal(r.status, 200);
  assert.equal((await llamar('/api/yo')).status, 200);
});

let sesion, token;
const verificar = ({ permiso, firma }) => { const v = createVerify('RSA-SHA256'); v.update(permiso); return v.verify(rsa.publicKey, Buffer.from(firma, 'base64')); };
const datosEA = { correo: 'ana@tep.test', login: '1520001', servidor: 'FTMO-Demo', broker: 'FTMO', tipo: 'demo', huella: 'MT5-1', version: '1.06' };

await prueba('el EA se activa y el permiso firmado se verifica con la clave pública', async () => {
  let r = await llamar('/v1/activar', { metodo: 'POST', origen: null, sinCookie: true, body: { ...datosEA, clave: 'TEP-AAAA-AAAA-AAAA-AAAA' } });
  assert.equal(r.data.codigo, 'CLAVE');
  r = await llamar('/v1/activar', { metodo: 'POST', origen: null, sinCookie: true, body: { ...datosEA, clave, version: '1.05' } });
  assert.equal(r.data.codigo, 'ACTUALIZAR');
  r = await llamar('/v1/activar', { metodo: 'POST', origen: null, sinCookie: true, body: { ...datosEA, clave: clave.toLowerCase() } });
  assert.equal(r.status, 200);
  assert.ok(verificar(r.data));
  const campos = r.data.permiso.split('|');
  assert.deepEqual([campos[0], campos[2], campos[3], campos[4], campos[5]], ['TEP1', '1520001', 'FTMO-Demo', 'MT5-1', 'ELITE']);
  ({ sesion, token } = r.data);
});

await prueba('ELITE no puede activar una segunda cuenta', async () => {
  const r = await llamar('/v1/activar', { metodo: 'POST', origen: null, sinCookie: true, body: { ...datosEA, clave, login: '999' } });
  assert.equal(r.data.codigo, 'MAX_CUENTAS');
});

await prueba('ELITE y GOAT permiten 1 cuenta MT5', async () => {
  const { results } = await env.DB.prepare("SELECT codigo, max_cuentas FROM planes WHERE codigo IN ('ELITE', 'GOAT')").all();
  assert.deepEqual(results.map((p) => p.max_cuentas), [1, 1]);
});

await prueba('renovar devuelve un permiso nuevo; la otra terminal pierde la sesión', async () => {
  let r = await llamar('/v1/renovar', { metodo: 'POST', origen: null, sinCookie: true, body: { sesion, token } });
  assert.equal(r.status, 200); assert.ok(verificar(r.data));
  const otra = await llamar('/v1/activar', { metodo: 'POST', origen: null, sinCookie: true, body: { ...datosEA, clave, huella: 'MT5-2' } });
  assert.equal(otra.status, 200);
  r = await llamar('/v1/renovar', { metodo: 'POST', origen: null, sinCookie: true, body: { sesion, token } });
  assert.equal(r.data.codigo, 'SESION');
  ({ sesion, token } = otra.data);
});

await prueba('el alumno ve la cuenta conectada y la libera desde el panel', async () => {
  let r = await llamar('/api/yo');
  const c = r.data.licencia.cuentas[0];
  assert.equal(c.login, '1520001'); assert.equal(c.conectada, true);
  r = await llamar('/api/licencia/liberar', { metodo: 'POST', body: { cuenta: c.id } });
  assert.equal(r.status, 200);
  assert.equal(r.data.licencia.cuentas.length, 0);
  assert.equal(r.data.licencia.cambiosRestantes, 1);
  r = await llamar('/v1/renovar', { metodo: 'POST', origen: null, sinCookie: true, body: { sesion, token } });
  assert.equal(r.data.codigo, 'SESION');
});

await prueba('una sesión vencida pide activar de nuevo (VENCIDA), distinta de otra terminal (SESION)', async () => {
  const r = await llamar('/v1/activar', { metodo: 'POST', origen: null, sinCookie: true, body: { ...datosEA, clave } });
  env.DB.raw.prepare('UPDATE sesiones_ea SET vence = 0 WHERE id = ?').run(r.data.sesion);
  const v = await llamar('/v1/renovar', { metodo: 'POST', origen: null, sinCookie: true, body: { sesion: r.data.sesion, token: r.data.token } });
  assert.equal(v.data.codigo, 'VENCIDA');
});

await prueba('descargas: solo con sesión y solo lo listado; el SET sale tal cual', async () => {
  const sinSesion = await worker.fetch(new Request(`${ORIGEN}/descargas/AlgoTEP.ex5`), env);
  assert.equal(sinSesion.status, 401);
  const lista = await llamar('/api/descargas');
  assert.deepEqual(lista.data.descargas.map((d) => d.archivo), ['AlgoTEP.ex5', 'AlgoTEP_M5_FONDEO_01.set']);
  const ex5 = await worker.fetch(new Request(`${ORIGEN}/descargas/AlgoTEP.ex5`, { headers: { cookie } }), env);
  assert.equal(ex5.status, 200);
  assert.match(ex5.headers.get('content-disposition'), /attachment; filename="AlgoTEP.ex5"/);
  assert.equal(await ex5.text(), 'EX5-BINARIO');
  const set = await worker.fetch(new Request(`${ORIGEN}/descargas/AlgoTEP_M5_FONDEO_01.set`, { headers: { cookie } }), env);
  assert.equal(await set.text(), DESCARGAS['/descargas/AlgoTEP_M5_FONDEO_01.set']);
  const oculto = await worker.fetch(new Request(`${ORIGEN}/descargas/oculto.set`, { headers: { cookie } }), env);
  assert.equal(oculto.status, 404, 'un archivo fuera de la lista no se sirve');
});

await prueba('pausar la licencia corta el EA; reactivar lo devuelve', async () => {
  let r = await llamar('/v1/activar', { metodo: 'POST', origen: null, sinCookie: true, body: { ...datosEA, clave } });
  assert.equal(r.status, 200);
  await llamar(`/api/admin/alumnos/${alumnoId}/pausar`, { metodo: 'POST', admin: ADMIN, body: {} });
  r = await llamar('/v1/activar', { metodo: 'POST', origen: null, sinCookie: true, body: { ...datosEA, clave } });
  assert.equal(r.data.codigo, 'PAUSADA');
  assert.equal((await llamar('/api/yo')).data.licencia.estado, 'SUSPENDIDA');
  assert.equal((await worker.fetch(new Request(`${ORIGEN}/descargas/AlgoTEP.ex5`, { headers: { cookie } }), env)).status, 403);
  assert.equal((await worker.fetch(new Request(`${ORIGEN}/descargas/AlgoTEP_M5_FONDEO_01.set`, { headers: { cookie } }), env)).status, 200, 'los SET no dependen de la licencia');
  assert.deepEqual((await llamar('/api/descargas')).data.descargas.map((d) => d.archivo), ['AlgoTEP_M5_FONDEO_01.set']);
  await llamar(`/api/admin/alumnos/${alumnoId}/reactivar`, { metodo: 'POST', admin: ADMIN, body: {} });
  r = await llamar('/v1/activar', { metodo: 'POST', origen: null, sinCookie: true, body: { ...datosEA, clave } });
  assert.equal(r.status, 200);
});

await prueba('nueva clave invalida la anterior (queda revocada) y la nueva funciona', async () => {
  await llamar(`/api/admin/alumnos/${alumnoId}/nueva-clave`, { metodo: 'POST', admin: ADMIN, body: {} });
  let r = await llamar('/v1/activar', { metodo: 'POST', origen: null, sinCookie: true, body: { ...datosEA, clave } });
  assert.equal(r.data.codigo, 'REVOCADA');
  const nueva = (await llamar('/api/yo')).data.licencia.clave;
  assert.notEqual(nueva, clave);
  r = await llamar('/v1/activar', { metodo: 'POST', origen: null, sinCookie: true, body: { ...datosEA, clave: nueva } });
  assert.equal(r.status, 200);
  clave = nueva;
});

await prueba('cambiar contraseña cierra las demás sesiones', async () => {
  const vieja = cookie;
  let r = await llamar('/api/contrasena', { metodo: 'POST', body: { actual: 'mala', nueva: 'nueva-contrasena-1' } });
  assert.equal(r.data.codigo, 'ACTUAL');
  r = await llamar('/api/contrasena', { metodo: 'POST', body: { actual: 'contrasena-larga', nueva: 'nueva-contrasena-1' } });
  assert.equal(r.status, 200);
  assert.notEqual(cookie, vieja);
  const actual = cookie; cookie = vieja;
  assert.equal((await llamar('/api/yo')).status, 401);
  cookie = actual;
  assert.equal((await llamar('/api/yo')).status, 200);
});

await prueba('5 intentos fallidos bloquean la entrada 15 minutos', async () => {
  cookie = '';
  for (let i = 0; i < 5; i++) await llamar('/api/entrar', { metodo: 'POST', body: { correo: 'luis@tep.test', contrasena: `mala-${i}-xxxxx` } });
  const r = await llamar('/api/entrar', { metodo: 'POST', body: { correo: 'luis@tep.test', contrasena: 'mala-otra-xxxx' } });
  assert.equal(r.status, 429);
});

await prueba('las páginas llevan cabeceras de seguridad', async () => {
  const r = await llamar('/');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'none'/);
});

console.log(`\n${pasadas} pruebas pasadas`);
