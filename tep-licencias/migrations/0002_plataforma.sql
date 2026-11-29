-- Migración 0002: plataforma de membresías y licencias por bot.
-- Conserva todos los datos de 0001:
--   * cada alumno pasa a la tabla nueva con el mismo id, un identificador público (uid) y su estado;
--   * su plan pasa a una membresía ACTIVA sin fecha de vencimiento (la fija un administrador);
--   * su clave de AlgoTEP sigue siendo la misma: la licencia ALGOTEP hereda su clave_version.
-- Sigue el procedimiento de SQLite para rehacer una tabla (crear, copiar, borrar, renombrar).

PRAGMA defer_foreign_keys = on;

-- Planes de membresía: precios, duración, beneficios y botón se editan desde la administración.
CREATE TABLE planes (
  codigo          TEXT PRIMARY KEY CHECK (codigo NOT GLOB '*[^A-Z0-9_]*' AND length(codigo) BETWEEN 2 AND 20),
  nombre          TEXT NOT NULL,
  descripcion     TEXT NOT NULL DEFAULT '',
  precio          REAL,
  moneda          TEXT NOT NULL DEFAULT 'USD',
  modalidad       TEXT NOT NULL DEFAULT '',
  duracion_dias   INTEGER CHECK (duracion_dias IS NULL OR duracion_dias > 0),
  beneficios      TEXT NOT NULL DEFAULT '[]',
  caracteristicas TEXT NOT NULL DEFAULT '[]',
  limitaciones    TEXT NOT NULL DEFAULT '[]',
  max_cuentas     INTEGER NOT NULL DEFAULT 1 CHECK (max_cuentas > 0),
  boton_texto     TEXT NOT NULL DEFAULT 'Quiero este plan',
  boton_url       TEXT NOT NULL DEFAULT '',
  destacado       INTEGER NOT NULL DEFAULT 0,
  publico         INTEGER NOT NULL DEFAULT 1,
  orden           INTEGER NOT NULL DEFAULT 0,
  actualizado     INTEGER NOT NULL
);

-- Contenido inicial tomado de la portada actual. Sin precio hasta que se configure.
INSERT INTO planes (codigo, nombre, descripcion, modalidad, beneficios, caracteristicas, limitaciones, max_cuentas, boton_texto, boton_url, destacado, publico, orden, actualizado) VALUES
  ('ELITE', 'ELITE', 'Pagas una sola vez y el ecosistema es tuyo para siempre, con todas las actualizaciones incluidas.', 'Pago único',
   '["Sistemas Oro y Nasdaq + actualizaciones","Live trading 3x semana, 4 meses","Chatbot con IA","Sesiones de calibración: Q&A, Backtesting, Mindset","Módulos con +250 videos y biblioteca de grabaciones","Comunidad privada Discord / Skool y Feminidad en Paz"]',
   '["Panel del alumno con tu licencia de AlgoTEP"]',
   '["AlgoTEP en 1 cuenta MT5 a la vez","2 cambios de cuenta MT5 al mes"]',
   1, 'Quiero ELITE', 'https://wa.me/573159160952?text=Hola%2C%20quiero%20informaci%C3%B3n%20de%20ELITE', 0, 1, 1, CAST(strftime('%s','now') AS INTEGER)),
  ('GOAT', 'GOAT', 'Todo lo de ELITE, con Fabián siguiendo tu operativa uno a uno.', 'Con entrevista',
   '["Todo lo de ELITE","Lunes: Masterclass de Mindset","Acompañamiento 1-1 GOAT","Chat 1-1 privado con Fabián por WhatsApp","Live trading 4x semana","Comunidad privada WhatsApp GOAT"]',
   '["Panel GOAT con tu licencia de AlgoTEP"]',
   '["AlgoTEP en 1 cuenta MT5 a la vez","2 cambios de cuenta MT5 al mes"]',
   1, 'Agendar entrevista GOAT', 'https://wa.me/573159160952?text=Hola%2C%20quiero%20agendar%20mi%20entrevista%20GOAT', 1, 1, 2, CAST(strftime('%s','now') AS INTEGER)),
  ('INTERNO', 'Interno', 'Cuentas del equipo de Trading en Paz.', '', '[]', '[]', '[]',
   50, 'Quiero este plan', '', 0, 0, 99, CAST(strftime('%s','now') AS INTEGER));

-- Bots que se pueden licenciar. La plataforma queda abierta a otros terminales además de MT5.
CREATE TABLE bots (
  id          INTEGER PRIMARY KEY,
  codigo      TEXT NOT NULL UNIQUE CHECK (codigo NOT GLOB '*[^A-Z0-9_]*' AND length(codigo) BETWEEN 2 AND 20),
  nombre      TEXT NOT NULL,
  descripcion TEXT NOT NULL DEFAULT '',
  plataforma  TEXT NOT NULL DEFAULT 'MT5',
  activo      INTEGER NOT NULL DEFAULT 1,
  creado      INTEGER NOT NULL,
  actualizado INTEGER NOT NULL
);
INSERT INTO bots (codigo, nombre, descripcion, plataforma, creado, actualizado) VALUES
  ('ALGOTEP', 'AlgoTEP', 'EA de oro (XAUUSD) para MetaTrader 5.', 'MT5', CAST(strftime('%s','now') AS INTEGER), CAST(strftime('%s','now') AS INTEGER));

-- Qué bots incluye cada plan.
CREATE TABLE plan_bots (
  plan   TEXT NOT NULL REFERENCES planes(codigo) ON UPDATE CASCADE,
  bot_id INTEGER NOT NULL REFERENCES bots(id),
  PRIMARY KEY (plan, bot_id)
);
INSERT INTO plan_bots (plan, bot_id) SELECT codigo, (SELECT id FROM bots WHERE codigo = 'ALGOTEP') FROM planes;

-- Membresía actual de cada alumno (una por alumno; el historial queda en eventos).
-- vence NULL = sin fecha de vencimiento. La membresía vale entre inicio y vence.
CREATE TABLE membresias (
  id            INTEGER PRIMARY KEY,
  alumno_id     INTEGER NOT NULL UNIQUE REFERENCES alumnos(id),
  plan          TEXT NOT NULL REFERENCES planes(codigo) ON UPDATE CASCADE,
  estado        TEXT NOT NULL CHECK (estado IN ('ACTIVA', 'VENCIDA', 'PENDIENTE', 'SUSPENDIDA')),
  inicio        INTEGER,
  vence         INTEGER,
  duracion_dias INTEGER,
  creado        INTEGER NOT NULL,
  actualizado   INTEGER NOT NULL
);
CREATE INDEX membresias_estado ON membresias(estado, vence);

INSERT INTO membresias (alumno_id, plan, estado, inicio, vence, duracion_dias, creado, actualizado)
  SELECT id, plan, 'ACTIVA', creado, NULL, NULL, creado, creado FROM alumnos;

-- Una licencia por alumno y bot. Solo una puede estar vigente (no revocada) a la vez: eso hace idempotente la generación.
-- La clave no se guarda: se deriva de alumno, bot y version con el secreto CLAVES_SECRET.
CREATE TABLE licencias (
  id          TEXT PRIMARY KEY,
  alumno_id   INTEGER NOT NULL REFERENCES alumnos(id),
  bot_id      INTEGER NOT NULL REFERENCES bots(id),
  plan        TEXT NOT NULL,
  version     INTEGER NOT NULL DEFAULT 1,
  estado      TEXT NOT NULL CHECK (estado IN ('ACTIVA', 'VENCIDA', 'REVOCADA', 'SUSPENDIDA')),
  motivo      TEXT NOT NULL DEFAULT '',
  activada    INTEGER,
  vence       INTEGER,
  creada      INTEGER NOT NULL,
  actualizada INTEGER NOT NULL
);
CREATE UNIQUE INDEX licencias_una_vigente ON licencias(alumno_id, bot_id) WHERE estado != 'REVOCADA';
CREATE INDEX licencias_estado ON licencias(estado);

INSERT INTO licencias (id, alumno_id, bot_id, plan, version, estado, motivo, activada, vence, creada, actualizada)
  SELECT 'LIC-' || upper(hex(randomblob(5))), id, (SELECT id FROM bots WHERE codigo = 'ALGOTEP'), plan, clave_version,
         CASE WHEN estado = 'pausada' OR pass_hash IS NULL THEN 'SUSPENDIDA' ELSE 'ACTIVA' END,
         CASE WHEN estado = 'pausada' THEN 'CUENTA_SUSPENDIDA' WHEN pass_hash IS NULL THEN 'CUENTA_SIN_VERIFICAR' ELSE '' END,
         CASE WHEN estado = 'activa' AND pass_hash IS NOT NULL THEN creado END, NULL, creado, creado
    FROM alumnos;

-- Alumnos con estado de cuenta, verificación de correo e identificador público.
-- Se copian aparte, se rehace la tabla y se vuelven a insertar con el mismo id: así las cuentas y sesiones
-- que apuntan a alumnos(id) siguen siendo válidas al cerrar la transacción.
CREATE TABLE alumnos_copia AS SELECT * FROM alumnos;
DROP TABLE alumnos;
CREATE TABLE alumnos (
  id          INTEGER PRIMARY KEY,
  uid         TEXT NOT NULL UNIQUE,
  correo      TEXT NOT NULL UNIQUE,
  nombre      TEXT NOT NULL DEFAULT '',
  estado      TEXT NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE', 'ACTIVA', 'DESACTIVADA', 'SUSPENDIDA', 'ELIMINADA')),
  verificado  INTEGER,
  pass_hash   TEXT,
  pass_sal    TEXT,
  codigo_alta TEXT,
  cambios_mes TEXT NOT NULL DEFAULT '',
  cambios_n   INTEGER NOT NULL DEFAULT 0,
  creado      INTEGER NOT NULL,
  actualizado INTEGER NOT NULL
);
-- Quien ya creó su contraseña con el código de alta que recibió por correo queda verificado.
INSERT INTO alumnos (id, uid, correo, nombre, estado, verificado, pass_hash, pass_sal, codigo_alta, cambios_mes, cambios_n, creado, actualizado)
  SELECT id, 'TEP-' || upper(hex(randomblob(5))), correo, nombre,
         CASE estado WHEN 'pausada' THEN 'SUSPENDIDA' ELSE 'ACTIVA' END,
         CASE WHEN pass_hash IS NOT NULL THEN creado END,
         pass_hash, pass_sal, codigo_alta, cambios_mes, cambios_n, creado, creado
    FROM alumnos_copia;
DROP TABLE alumnos_copia;

-- Enlaces de un solo uso enviados por correo (verificar la cuenta y restablecer la contraseña). Solo se guarda el hash.
CREATE TABLE tokens (
  hash      TEXT PRIMARY KEY,
  alumno_id INTEGER NOT NULL REFERENCES alumnos(id),
  tipo      TEXT NOT NULL CHECK (tipo IN ('VERIFICAR', 'RESTABLECER')),
  vence     INTEGER NOT NULL,
  creado    INTEGER NOT NULL
);
CREATE INDEX tokens_alumno ON tokens(alumno_id, tipo);

-- Roles de administración además de ADMIN_EMAILS (que siempre son ADMIN).
CREATE TABLE admins (
  correo TEXT PRIMARY KEY,
  rol    TEXT NOT NULL CHECK (rol IN ('ADMIN', 'SOPORTE', 'LECTURA')),
  creado INTEGER NOT NULL,
  por    TEXT NOT NULL DEFAULT ''
);

-- Historial de auditoría: quién hizo cada cambio y sobre qué.
ALTER TABLE eventos ADD COLUMN actor TEXT NOT NULL DEFAULT '';
ALTER TABLE eventos ADD COLUMN objeto TEXT NOT NULL DEFAULT '';
CREATE INDEX eventos_fecha ON eventos(fecha);
