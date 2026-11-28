-- Base de datos D1 de Trading en Paz: alumnos, licencias de AlgoTEP y sesiones.
-- Se aplica una vez con: npx wrangler d1 execute tep-db --remote --file=schema.sql

CREATE TABLE IF NOT EXISTS alumnos (
  id            INTEGER PRIMARY KEY,
  correo        TEXT NOT NULL UNIQUE,
  nombre        TEXT NOT NULL DEFAULT '',
  plan          TEXT NOT NULL CHECK (plan IN ('ELITE', 'GOAT', 'INTERNO')),
  estado        TEXT NOT NULL DEFAULT 'activa' CHECK (estado IN ('activa', 'pausada')),
  clave_version INTEGER NOT NULL DEFAULT 1,
  pass_hash     TEXT,
  pass_sal      TEXT,
  codigo_alta   TEXT,
  cambios_mes   TEXT NOT NULL DEFAULT '',
  cambios_n     INTEGER NOT NULL DEFAULT 0,
  creado        INTEGER NOT NULL
);

-- Cuentas MT5 que ocupan una plaza de la licencia. liberada = NULL mientras ocupa plaza.
CREATE TABLE IF NOT EXISTS cuentas (
  id        INTEGER PRIMARY KEY,
  alumno_id INTEGER NOT NULL REFERENCES alumnos(id),
  login     TEXT NOT NULL,
  servidor  TEXT NOT NULL,
  broker    TEXT NOT NULL DEFAULT '',
  tipo      TEXT NOT NULL DEFAULT 'real',
  huella    TEXT NOT NULL,
  primera   INTEGER NOT NULL,
  ultima    INTEGER NOT NULL,
  liberada  INTEGER
);
CREATE INDEX IF NOT EXISTS cuentas_alumno ON cuentas(alumno_id, liberada);

-- Una sesión del EA por cuenta: la última terminal que se activa reemplaza a la anterior.
CREATE TABLE IF NOT EXISTS sesiones_ea (
  id         TEXT PRIMARY KEY,
  cuenta_id  INTEGER NOT NULL UNIQUE REFERENCES cuentas(id),
  token_hash TEXT NOT NULL,
  vence      INTEGER NOT NULL
);

-- Sesiones de la web (cookie). Se guarda solo el hash del identificador.
CREATE TABLE IF NOT EXISTS sesiones_web (
  id_hash   TEXT PRIMARY KEY,
  alumno_id INTEGER NOT NULL REFERENCES alumnos(id),
  vence     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sesiones_web_alumno ON sesiones_web(alumno_id);

-- Intentos fallidos de entrada, por correo y por IP, para frenar ataques de fuerza bruta.
CREATE TABLE IF NOT EXISTS intentos (
  clave   TEXT PRIMARY KEY,
  n       INTEGER NOT NULL,
  ventana INTEGER NOT NULL
);

-- Registro de lo importante (no se registran las renovaciones del EA para ahorrar escrituras).
CREATE TABLE IF NOT EXISTS eventos (
  id        INTEGER PRIMARY KEY,
  alumno_id INTEGER,
  tipo      TEXT NOT NULL,
  detalle   TEXT NOT NULL DEFAULT '',
  fecha     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS eventos_alumno ON eventos(alumno_id, fecha);
