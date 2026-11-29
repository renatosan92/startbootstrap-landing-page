// Genera el par de claves RSA-2048 que firma los permisos del EA y un secreto para las claves de licencia.
// Crea la carpeta claves/ (está en .gitignore). La clave privada no se comparte con nadie.

import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { mqhDeClavePublica } from './clave-ea.mjs';

if (existsSync('claves/privada.pem')) {
  console.error('Ya existe claves/privada.pem. Bórrala a mano solo si de verdad quieres cambiar las claves (el EA dejaría de aceptar permisos hasta actualizarlo).');
  process.exit(1);
}

const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicExponent: 65537,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

mkdirSync('claves', { recursive: true });
writeFileSync('claves/privada.pem', privateKey);
writeFileSync('claves/publica.pem', publicKey);
writeFileSync('claves/claves-secret.txt', randomBytes(32).toString('hex'));
writeFileSync('claves/AlgoTEP_ClavePublica.mqh', mqhDeClavePublica(publicKey));

console.log('Listo. Ahora ejecuta:');
console.log('  npx wrangler secret put RSA_PRIVATE_KEY   (pega el contenido de claves/privada.pem)');
console.log('  npx wrangler secret put CLAVES_SECRET     (pega el contenido de claves/claves-secret.txt)');
console.log('La clave pública va dentro del EA: copia claves/AlgoTEP_ClavePublica.mqh junto a AlgoTEP.mq5 y compila.');
