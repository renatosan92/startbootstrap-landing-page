// Copia AlgoTEP.ex5 y los SET files a public/descargas/ y escribe la lista que ve el alumno en su panel.
// Uso: npm run descargas -- "C:\Users\renat\Desktop\Metatrader"
//   toma <carpeta>/build/AlgoTEP.ex5 y <carpeta>/setfiles/AlgoTEP_*.set
// Compila antes AlgoTEP con AlgoTEP_Licencia.mqh y tu AlgoTEP_ClavePublica.mqh: el .ex5 que se copia es el que bajan los alumnos.

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const carpeta = process.argv[2];
if (!carpeta) {
  console.error('Falta la carpeta de Metatrader. Ejemplo: npm run descargas -- "C:\\Users\\renat\\Desktop\\Metatrader"');
  process.exit(1);
}
const ex5 = join(carpeta, 'build', 'AlgoTEP.ex5');
const carpetaSets = join(carpeta, 'setfiles');
if (!existsSync(ex5)) {
  console.error(`No encuentro ${ex5}. Compila AlgoTEP primero.`);
  process.exit(1);
}

const destino = 'public/descargas';
rmSync(destino, { recursive: true, force: true });
mkdirSync(destino, { recursive: true });

// Los SET salen sin clave ni correo: el servidor pone los del alumno al descargarlos.
function limpiarSet(texto) {
  let t = texto.replace(/licencias\.tradingenpaz\.com/g, 'clave.tradingenpaz.com');
  t = t.replace(/^LicenseKey=.*$/m, 'LicenseKey=').replace(/^EmailRegistrado=.*$/m, 'EmailRegistrado=');
  if (!/^LicenseKey=/m.test(t)) t = `LicenseKey=\r\n${t}`;
  if (!/^EmailRegistrado=/m.test(t)) t = t.replace(/^LicenseKey=.*$/m, (l) => `${l}\r\nEmailRegistrado=`);
  return t;
}

const PERFILES = { CONSERVADOR: 'Conservador', AGRESIVO: 'Agresivo', FONDEO: 'Fondeo' };
const lista = [];

copyFileSync(ex5, join(destino, 'AlgoTEP.ex5'));
lista.push({ archivo: 'AlgoTEP.ex5', nombre: 'AlgoTEP', tipo: 'ea', tamano: statSync(ex5).size });

const sets = readdirSync(carpetaSets).filter((f) => /^AlgoTEP_[A-Za-z0-9_]+\.set$/.test(f)).sort();
for (const archivo of sets) {
  const texto = limpiarSet(readFileSync(join(carpetaSets, archivo), 'latin1'));
  writeFileSync(join(destino, archivo), texto, 'latin1');
  const [, tf, perfil, numero] = archivo.match(/^AlgoTEP_(M\d+)_([A-Z]+)_(\d+)\.set$/) ?? [];
  lista.push({
    archivo,
    nombre: perfil ? `${PERFILES[perfil] ?? perfil} ${numero} · ${tf}` : archivo.replace(/\.set$/, ''),
    tipo: 'set',
    grupo: PERFILES[perfil] ?? 'Otros',
    detalle: (texto.match(/^Recomendaciones=(.*)$/m)?.[1] ?? '').trim(),
  });
}

writeFileSync(join(destino, 'lista.json'), `${JSON.stringify(lista, null, 2)}\n`);
console.log(`Listo: AlgoTEP.ex5 y ${sets.length} SET en ${destino}/. Publica con npm run deploy.`);
