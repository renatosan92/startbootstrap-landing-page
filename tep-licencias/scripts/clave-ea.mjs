// Escribe claves/AlgoTEP_ClavePublica.mqh con el módulo de claves/publica.pem, para compilar AlgoTEP.
// Ese archivo va junto a AlgoTEP.mq5 y AlgoTEP_Licencia.mqh. La clave pública no es secreta.

import { createPublicKey } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

export function mqhDeClavePublica(pem) {
  const jwk = createPublicKey(pem).export({ format: 'jwk' });
  const modulo = Buffer.from(jwk.n, 'base64url').toString('hex').toUpperCase();
  if (jwk.e !== 'AQAB' || modulo.length !== 512) throw new Error('AlgoTEP espera una clave RSA-2048 con exponente 65537.');
  return `// Clave pública RSA-2048 (e=65537) que verifica los permisos de clave.tradingenpaz.com.
// Generado por "npm run clave-ea" desde claves/publica.pem. No lo edites a mano.
#define TEP_MODULO_HEX "${modulo}"
`;
}

if (process.argv[1]?.endsWith('clave-ea.mjs')) {
  writeFileSync('claves/AlgoTEP_ClavePublica.mqh', mqhDeClavePublica(readFileSync('claves/publica.pem', 'utf8')));
  console.log('Listo: claves/AlgoTEP_ClavePublica.mqh. Cópialo junto a AlgoTEP.mq5 y compila AlgoTEP.');
}
