"""Cambia en AlgoTEP.mq5 el bloque de licencia antiguo (sin servidor) por #include "AlgoTEP_Licencia.mqh".

Uso: python aplicar-licencia.py RUTA\\AlgoTEP.mq5
Escribe el archivo cambiado en el mismo sitio y deja una copia del original como AlgoTEP.mq5.antes-licencia.
Si el archivo ya incluye AlgoTEP_Licencia.mqh, no hace nada.
"""

import shutil
import sys
from pathlib import Path

INICIO = "bool g_license_valid=false;"
FIN = "// Execution safeguards"
INCLUDE = '#include "AlgoTEP_Licencia.mqh"   // licencia: activar, renovar y verificar el permiso firmado TEP1\n\n'


def aplicar(texto: str) -> str:
    if "AlgoTEP_Licencia.mqh" in texto:
        return texto
    i = texto.find(INICIO)
    j = texto.find(FIN, i)
    if i < 0 or j < 0 or texto.count(INICIO) != 1:
        raise SystemExit("No encuentro el bloque de licencia antiguo (de 'bool g_license_valid=false;' a '// Execution safeguards').")
    bloque = texto[i:j]
    for nombre in ("bool LicenseValidate()", "bool ConnectionAllowed()", "void SendSessionClose(const int reason)"):
        if nombre not in bloque:
            raise SystemExit(f"El bloque de licencia no tiene {nombre}; revisa el archivo a mano.")
    return texto[:i] + INCLUDE + texto[j:]


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    ruta = Path(sys.argv[1])
    original = ruta.read_bytes()
    texto = original.decode("utf-8-sig")
    nuevo = aplicar(texto)
    if nuevo == texto:
        print("Ya usa AlgoTEP_Licencia.mqh; no cambio nada.")
        return
    shutil.copyfile(ruta, ruta.with_name(ruta.name + ".antes-licencia"))
    bom = "﻿" if original.startswith(b"\xef\xbb\xbf") else ""
    ruta.write_text(bom + nuevo, encoding="utf-8", newline="")
    print(f"Listo: {ruta}. Pon AlgoTEP_Licencia.mqh y AlgoTEP_ClavePublica.mqh en la misma carpeta y compila.")


if __name__ == "__main__":
    main()
