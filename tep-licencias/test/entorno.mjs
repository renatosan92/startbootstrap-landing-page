// Entorno local: D1 simulado con node:sqlite, archivos de public/ y claves de prueba.
// Lo usan las pruebas (run.mjs) y el servidor local (local.mjs).

import { DatabaseSync } from 'node:sqlite';
import { generateKeyPairSync, createSign } from 'node:crypto';
import { readFileSync, existsSync, readdirSync } from 'node:fs';

const CARPETA_MIGRACIONES = new URL('../migrations/', import.meta.url);
export const MIGRACIONES = readdirSync(CARPETA_MIGRACIONES).filter((f) => f.endsWith('.sql')).sort();

// Aplica las migraciones en orden, cada una en su transacción, como "wrangler d1 migrations apply".
export function migrar(db, hasta = MIGRACIONES.length) {
  for (const f of MIGRACIONES.slice(0, hasta)) {
    db.exec('BEGIN');
    try { db.exec(readFileSync(new URL(f, CARPETA_MIGRACIONES), 'utf8')); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
  }
}

// D1 simulado sobre una base node:sqlite: la misma interfaz (prepare/bind/first/all/run y batch en una transacción).
export function d1Sobre(db) {
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => db.prepare(sql).run(...args),
  });
  return {
    prepare: (sql) => stmt(sql),
    batch: async (stmts) => {
      db.exec('BEGIN');
      try { for (const s of stmts) await s.run(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
    raw: db,
  };
}

export function crearEntorno() {
  const db = new DatabaseSync(':memory:');
  migrar(db);

  const assets = {
    fetch: async (req) => {
      const p = new URL(req.url).pathname;
      const f = new URL(`../public${p === '/' ? '/index.html' : p.endsWith('.html') || p.includes('.') ? p : `${p}.html`}`, import.meta.url);
      const tipos = { json: 'application/json', css: 'text/css', js: 'text/javascript', png: 'image/png', webp: 'image/webp', html: 'text/html; charset=utf-8' };
      const ext = f.pathname.split('.').pop();
      return existsSync(f) ? new Response(readFileSync(f), { headers: { 'content-type': tipos[ext] ?? 'application/octet-stream' } }) : new Response('No existe', { status: 404 });
    },
  };

  const rsa = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  const access = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const accessJwk = { ...access.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256' };

  const env = {
    DB: d1Sobre(db), ASSETS: assets,
    RSA_PRIVATE_KEY: rsa.privateKey, CLAVES_SECRET: 'secreto-de-prueba',
    ACCESS_TEAM: 'tep', ACCESS_AUD: 'aud-prueba', ADMIN_EMAILS: 'admin@tep.test',
    RESEND_API_KEY: 're_prueba', CORREO_REMITENTE: 'Trading en Paz <hola@tep.test>',
  };

  // Correos enviados (Resend simulado). Las pruebas leen aquí los enlaces de verificación y de restablecer.
  const correos = [];
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async (u, opciones, ...r) => {
    if (String(u) === 'https://tep.cloudflareaccess.com/cdn-cgi/access/certs') return new Response(JSON.stringify({ keys: [accessJwk] }));
    if (String(u) === 'https://api.resend.com/emails') {
      const c = JSON.parse(opciones.body);
      correos.push({ para: c.to[0], asunto: c.subject, texto: c.text });
      return new Response('{"id":"x"}');
    }
    return fetchOriginal(u, opciones, ...r);
  };

  const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  function jwt(email, aud = 'aud-prueba') {
    const cuerpo = `${b64u({ alg: 'RS256', kid: 'k1' })}.${b64u({ email, aud: [aud], exp: Math.floor(Date.now() / 1000) + 3600 })}`;
    const s = createSign('RSA-SHA256'); s.update(cuerpo);
    return `${cuerpo}.${s.sign(access.privateKey).toString('base64url')}`;
  }
  return { env, rsa, jwt, correos };
}
