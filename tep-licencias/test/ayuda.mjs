// Ayudas comunes de las pruebas: llamar al Worker como lo haría el navegador o el EA y contar pruebas.

import worker from '../src/index.js';

export const ORIGEN = 'https://tradingenpaz.com';

// Un cliente con su propia cookie, como un navegador.
export function cliente(env) {
  const c = { cookie: '' };
  c.llamar = async (ruta, { metodo = 'GET', body, admin, origen = ORIGEN, sinCookie = false } = {}) => {
    const headers = {};
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (metodo === 'POST' && origen) headers.origin = origen;
    if (c.cookie && !sinCookie) headers.cookie = c.cookie;
    if (admin) headers['cf-access-jwt-assertion'] = admin;
    const r = await worker.fetch(new Request(`${ORIGEN}${ruta}`, { method: metodo, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' }), env);
    const sc = r.headers.get('set-cookie');
    if (sc) c.cookie = sc.split(';')[0].endsWith('=') ? '' : sc.split(';')[0];
    const tipo = r.headers.get('content-type') ?? '';
    return { status: r.status, data: tipo.includes('json') ? await r.json() : null, texto: tipo.includes('html') ? await r.text() : null, headers: r.headers, setCookie: sc };
  };
  return c;
}

export function contador() {
  let pasadas = 0;
  return {
    async prueba(nombre, fn) {
      await fn();
      pasadas++;
      console.log(`ok - ${nombre}`);
    },
    fin: () => console.log(`\n${pasadas} pruebas pasadas`),
  };
}

// Mueve el reloj del Worker (Date.now) para probar vencimientos sin esperar.
export function reloj() {
  const real = Date.now;
  let desfase = 0;
  Date.now = () => real() + desfase;
  return { avanzar: (segundos) => { desfase += segundos * 1000; }, reiniciar: () => { desfase = 0; } };
}

export const enlaceDe = (correo) => correo.texto.match(/https:\/\/\S+token=([a-f0-9]{64})/)?.[1];
