// La migración 0002 sobre una base con datos de la versión anterior: no se pierde nada y AlgoTEP sigue funcionando
// con las mismas claves. Uso: npm test

import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { hmacHex, hashContrasena } from '../src/util.js';
import { crearEntorno, d1Sobre, migrar } from './entorno.mjs';
import { cliente, contador } from './ayuda.mjs';

const { prueba, fin } = contador();
const { env } = crearEntorno();

// Base nueva solo con 0001 y datos como los de producción antes de esta versión.
const db = new DatabaseSync(':memory:');
migrar(db, 1);
const { hash, sal } = await hashContrasena('contrasena-antigua');
db.exec(`
  INSERT INTO alumnos (id, correo, nombre, plan, estado, clave_version, pass_hash, pass_sal, cambios_mes, cambios_n, creado) VALUES
    (1, 'luis@tep.test', 'Luis', 'GOAT', 'activa', 3, '${hash}', '${sal}', '2026-11', 1, 1700000000),
    (2, 'marta@tep.test', 'Marta', 'ELITE', 'pausada', 1, '${hash}', '${sal}', '', 0, 1700000100),
    (3, 'ana@tep.test', 'Ana', 'ELITE', 'activa', 1, NULL, NULL, '', 0, 1700000200);
  UPDATE alumnos SET codigo_alta = 'K7PM2QXA' WHERE id = 3;
  INSERT INTO cuentas (id, alumno_id, login, servidor, broker, tipo, huella, primera, ultima) VALUES (1, 1, '1520001', 'FTMO-Server3', 'FTMO', 'real', 'h', 1, 1);
  INSERT INTO sesiones_web (id_hash, alumno_id, vence) VALUES ('x', 1, 9999999999);
  INSERT INTO eventos (alumno_id, tipo, detalle, fecha) VALUES (1, 'alta', 'GOAT', 1700000000);
`);
// Clave de AlgoTEP como la calculaba la versión anterior: HMAC de algotep:<id>:<clave_version>.
const claveAntigua = async (id, version) => {
  const h = await hmacHex(env.CLAVES_SECRET, `algotep:${id}:${version}`);
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let o = '';
  for (let i = 0; i < 16; i++) o += A[parseInt(h.slice(i * 2, i * 2 + 2), 16) % A.length];
  return `TEP-${o.slice(0, 4)}-${o.slice(4, 8)}-${o.slice(8, 12)}-${o.slice(12, 16)}`;
};
const claveLuis = await claveAntigua(1, 3);

migrar(db);
const filas = (sql, ...a) => db.prepare(sql).all(...a);

await prueba('cada alumno conserva id, correo, contraseña y cambios; el estado pasa a mayúsculas', async () => {
  const a = filas('SELECT * FROM alumnos ORDER BY id');
  assert.deepEqual(a.map((x) => [x.id, x.correo, x.estado]), [[1, 'luis@tep.test', 'ACTIVA'], [2, 'marta@tep.test', 'SUSPENDIDA'], [3, 'ana@tep.test', 'ACTIVA']]);
  assert.equal(a[0].pass_hash, hash); assert.equal(a[0].cambios_n, 1); assert.equal(a[2].codigo_alta, 'K7PM2QXA');
  assert.ok(a[0].verificado && a[1].verificado && !a[2].verificado, 'verificado = ya creó su contraseña con el código');
  assert.equal(new Set(a.map((x) => x.uid)).size, 3);
});

await prueba('el plan pasa a una membresía ACTIVA sin vencimiento y la licencia de AlgoTEP hereda la versión de su clave', async () => {
  assert.deepEqual(filas('SELECT alumno_id, plan, estado, vence FROM membresias ORDER BY alumno_id').map((m) => [m.alumno_id, m.plan, m.estado, m.vence]),
    [[1, 'GOAT', 'ACTIVA', null], [2, 'ELITE', 'ACTIVA', null], [3, 'ELITE', 'ACTIVA', null]]);
  assert.deepEqual(filas('SELECT alumno_id, version, estado FROM licencias ORDER BY alumno_id').map((l) => [l.alumno_id, l.version, l.estado]),
    [[1, 3, 'ACTIVA'], [2, 1, 'SUSPENDIDA'], [3, 1, 'SUSPENDIDA']]);
});

await prueba('cuentas MT5, sesiones e historial siguen ahí y las claves foráneas cuadran', async () => {
  assert.equal(filas('SELECT COUNT(*) AS n FROM cuentas')[0].n, 1);
  assert.equal(filas('SELECT COUNT(*) AS n FROM sesiones_web')[0].n, 1);
  assert.equal(filas('SELECT COUNT(*) AS n FROM eventos')[0].n, 1);
  assert.deepEqual(filas('PRAGMA foreign_key_check'), []);
});

await prueba('tras migrar, el EA de un alumno antiguo se activa con su clave de siempre', async () => {
  const migrado = { ...env, DB: d1Sobre(db) };
  const ea = cliente(migrado);
  const r = await ea.llamar('/v1/activar', { metodo: 'POST', origen: null, body: { correo: 'luis@tep.test', clave: claveLuis, login: '1520001', servidor: 'FTMO-Server3', huella: 'h2', version: '1.06' } });
  assert.equal(r.status, 200);
  assert.equal(r.data.permiso.split('|')[5], 'GOAT');
  const marta = await ea.llamar('/v1/activar', { metodo: 'POST', origen: null, body: { correo: 'marta@tep.test', clave: await claveAntigua(2, 1), login: '9', servidor: 'S', huella: 'h', version: '1.06' } });
  assert.equal(marta.data.codigo, 'PAUSADA', 'la licencia pausada sigue pausada');
  const web = cliente(migrado);
  assert.equal((await web.llamar('/api/entrar', { metodo: 'POST', body: { correo: 'luis@tep.test', contrasena: 'contrasena-antigua' } })).status, 200, 'la contraseña de siempre sigue sirviendo');
  const yo = (await web.llamar('/api/yo')).data;
  assert.equal(yo.licencia.clave, claveLuis);
  assert.equal(yo.membresia.vence, null);
});

fin();
