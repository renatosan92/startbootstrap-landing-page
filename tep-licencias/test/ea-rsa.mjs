// Prueba la verificación RSA de AlgoTEP_Licencia.mqh fuera de MetaTrader: compila con g++ el bloque
// <TEP-RSA> (MQL5 y C++ comparten esa sintaxis salvo los arreglos por referencia) y lo compara con node:crypto.
// Uso: npm run test:ea   (necesita g++; en Windows, desde WSL o Git Bash con MinGW)

import { createSign, createHash, generateKeyPairSync, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { mqhDeClavePublica } from '../scripts/clave-ea.mjs';

const mqh = readFileSync(new URL('../ea/AlgoTEP_Licencia.mqh', import.meta.url), 'utf8');
const rsa = mqh.slice(mqh.indexOf('// <TEP-RSA>'), mqh.indexOf('// </TEP-RSA>'));
const cpp = rsa
  .replace(/const (\w+) &(\w+)\[\]/g, 'const $1 *$2')
  .replace(/(\w+) &(\w+)\[\]/g, '$1 *$2')
  .replace(/ArrayInitialize\((\w+),0\)/g, 'memset($1,0,sizeof(uint)*TEP_LIMBS)')
  .replace(/ArraySize\(firma\)/g, 'TEP_LIMBS*4')
  .replace(/ArraySize\(hash\)/g, '32')
  .replace(/StringLen\(hex\)/g, '(int)hex.size()')
  .replace(/StringGetCharacter\(hex,([^)]+)\)/g, 'hex[$1]');

const dir = mkdtempSync(join(tmpdir(), 'tep-ea-'));
writeFileSync(join(dir, 'rsa.cpp'), `#include <cstring>
#include <cstdio>
#include <string>
#include <iostream>
#define uint unsigned int
#define ulong unsigned long long
#define uchar unsigned char
#define ushort unsigned short
#define string std::string
#define TEP_LIMBS 64
${cpp.replace('memset(t,0,sizeof(uint)*TEP_LIMBS)', 'memset(t,0,sizeof(t))')}
static void hexBytes(const string &h, uchar *out){ for(size_t i=0;i<h.size()/2;i++) out[i]=(uchar)std::stoi(h.substr(2*i,2),nullptr,16); }
int main(){ string mod,firma,hash; uint n[TEP_LIMBS]; uchar f[256],hb[32];
  while(std::cin>>mod>>firma>>hash){ if(!TepHexALimbs(mod,n)){puts("MOD");continue;} hexBytes(firma,f); hexBytes(hash,hb); puts(TepRsaVerifica(f,hb,n)?"OK":"NO"); } }
`);
execFileSync('g++', ['-O2', '-std=c++17', '-o', join(dir, 'rsa'), join(dir, 'rsa.cpp')], { stdio: 'inherit' });

const casos = [];
const esperado = [];
for (let k = 0; k < 6; k++) {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  const otra = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } }).privateKey;
  const modulo = mqhDeClavePublica(publicKey).match(/"([0-9A-F]{512})"/)[1];
  for (let j = 0; j < 4; j++) {
    const permiso = `TEP1|${k}|152000${j}|FTMO-Demo|MT5-TERMINAL-ID-${randomBytes(4).readUInt32BE()}|GOAT|${1764400000 + j}|3600|1.06|Licencia GOAT activa. Cuentas 1 de 1. ñ`;
    const firma = (pk, texto) => { const s = createSign('RSA-SHA256'); s.update(texto); return s.sign(pk).toString('hex'); };
    const hash = (t) => createHash('sha256').update(t).digest('hex');
    casos.push(`${modulo} ${firma(privateKey, permiso)} ${hash(permiso)}`); esperado.push('OK');
    casos.push(`${modulo} ${firma(privateKey, permiso)} ${hash(permiso + 'x')}`); esperado.push('NO');   // permiso cambiado
    casos.push(`${modulo} ${firma(otra, permiso)} ${hash(permiso)}`); esperado.push('NO');               // firmado con otra clave
    const f = Buffer.from(firma(privateKey, permiso), 'hex'); f[100] ^= 1;
    casos.push(`${modulo} ${f.toString('hex')} ${hash(permiso)}`); esperado.push('NO');                  // firma alterada
  }
  casos.push(`${modulo} ${'FF'.repeat(256)} ${'00'.repeat(32)}`); esperado.push('NO');                    // firma mayor que el módulo
}
const salida = execFileSync(join(dir, 'rsa'), { input: casos.join('\n') + '\n' }).toString().trim().split('\n');
assert.deepEqual(salida, esperado);
console.log(`ea-rsa: ${salida.length} casos correctos (${esperado.filter((e) => e === 'OK').length} firmas válidas aceptadas, el resto rechazadas).`);
