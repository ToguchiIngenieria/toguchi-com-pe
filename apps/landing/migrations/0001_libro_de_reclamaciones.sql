-- EL LIBRO DE RECLAMACIONES, EN SU PROPIA D1 (D-154): base `libro-reclamaciones`,
-- de uso exclusivo del libro y ligada solo al Worker `toguchi-landing`.
--
-- Una fila de `hojas` es una Hoja de Reclamacion Virtual completa, con los campos
-- del formato oficial de Indecopi y ninguno mas, y lo que la politica de privacidad
-- declara del envio: la fecha, la hora y la IP.
--
-- CONSERVACION. Como minimo dos años desde el registro, y pasado ese plazo se
-- elimina (politica de privacidad, 2.2). Sin TTL: `conservar_hasta` es el ultimo dia
-- en que la hoja se conserva, la vista `hojas_vencidas` dice cuales ya lo pasaron, y
-- la base no deja borrar ninguna otra. Borrarlas es un acto, no un automatismo.
--
-- LA FECHA Y LA HORA DE LIMA SE CALCULAN, NO SE ESCRIBEN. Se guarda un solo instante,
-- en UTC, y la fecha de Lima sale de el restando cinco horas: el Peru no cambia de
-- hora. Si algun dia lo hiciera, aqui hay que cambiarlo.
--
-- LAS DOS FECHAS DEL PLAZO SI SE ESCRIBEN. La limite y la del recordatorio dependen de
-- los feriados, que viven en `src/lib/plazo.ts`. El servidor las calcula al registrar,
-- y asi nadie mas necesita una copia de esa lista.

-- El ultimo numero dado cada año. El correlativo es uno solo para todo el libro y
-- vuelve a 1 cada año: 00001-2026. Va en su tabla, y no como el maximo de `hojas`,
-- para que un numero no se repita cuando se elimine una hoja vencida.
CREATE TABLE correlativos (
  anio   INTEGER PRIMARY KEY,
  ultimo INTEGER NOT NULL CHECK (ultimo BETWEEN 1 AND 99999)
) STRICT;

CREATE TABLE hojas (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  anio               INTEGER NOT NULL,
  correlativo        INTEGER NOT NULL CHECK (correlativo BETWEEN 1 AND 99999),
  numero             TEXT NOT NULL GENERATED ALWAYS AS (printf('%05d-%04d', correlativo, anio)) VIRTUAL,

  registrada_en      TEXT NOT NULL
                     CHECK (strftime('%Y-%m-%dT%H:%M:%fZ', registrada_en) IS registrada_en),
  fecha_registro     TEXT NOT NULL GENERATED ALWAYS AS (date(registrada_en, '-5 hours')) VIRTUAL,
  hora_registro      TEXT NOT NULL GENERATED ALWAYS AS (strftime('%H:%M:%S', registrada_en, '-5 hours')) VIRTUAL,
  fecha_recordatorio TEXT NOT NULL CHECK (date(fecha_recordatorio) IS fecha_recordatorio),
  fecha_limite       TEXT NOT NULL CHECK (date(fecha_limite) IS fecha_limite),
  conservar_hasta    TEXT NOT NULL GENERATED ALWAYS AS (date(registrada_en, '-5 hours', '+2 years')) VIRTUAL,

  -- 1. Identificacion del consumidor reclamante
  nombre             TEXT NOT NULL CHECK (length(nombre) BETWEEN 1 AND 150),
  tipo_documento     TEXT NOT NULL CHECK (tipo_documento IN ('DNI', 'CE')),
  numero_documento   TEXT NOT NULL,
  domicilio          TEXT NOT NULL CHECK (length(domicilio) BETWEEN 1 AND 250),
  telefono           TEXT CHECK (telefono IS NULL OR length(telefono) BETWEEN 6 AND 20),
  email              TEXT CHECK (email IS NULL OR length(email) BETWEEN 6 AND 254),
  apoderado          TEXT CHECK (apoderado IS NULL OR length(apoderado) BETWEEN 1 AND 150),

  -- 2. Identificacion del bien contratado. El nombre se copia del registro de
  -- secciones porque la hoja tiene que decir lo que decia ese dia.
  bien               TEXT NOT NULL CHECK (length(bien) BETWEEN 1 AND 60 AND bien NOT GLOB '*[^a-z0-9-]*'),
  bien_nombre        TEXT NOT NULL CHECK (length(bien_nombre) BETWEEN 1 AND 120),
  bien_tipo          TEXT NOT NULL CHECK (bien_tipo IN ('producto', 'servicio')),
  monto_centimos     INTEGER CHECK (monto_centimos IS NULL OR monto_centimos BETWEEN 0 AND 99999999999),
  descripcion        TEXT CHECK (descripcion IS NULL OR length(descripcion) BETWEEN 1 AND 500),

  -- 3. Detalle de la reclamacion y pedido del consumidor
  tipo               TEXT NOT NULL CHECK (tipo IN ('reclamo', 'queja')),
  detalle            TEXT NOT NULL CHECK (length(detalle) BETWEEN 1 AND 3000),
  pedido             TEXT NOT NULL CHECK (length(pedido) BETWEEN 1 AND 2000),

  -- La firma del consumidor: la casilla de veracidad, y la IP del envio.
  declaracion        INTEGER NOT NULL CHECK (declaracion = 1),
  ip                 TEXT CHECK (ip IS NULL OR (length(ip) BETWEEN 2 AND 45 AND ip NOT GLOB '*[^0-9a-fA-F:.]*')),

  -- 4. Observaciones y acciones adoptadas por el proveedor
  observaciones      TEXT CHECK (observaciones IS NULL OR length(observaciones) BETWEEN 1 AND 5000),
  fecha_respuesta    TEXT CHECK (fecha_respuesta IS NULL OR date(fecha_respuesta) IS fecha_respuesta),

  -- El aviso al proveedor y su recordatorio: cuando salieron.
  avisada_en         TEXT CHECK (avisada_en IS NULL OR strftime('%Y-%m-%dT%H:%M:%fZ', avisada_en) IS avisada_en),
  recordada_en       TEXT CHECK (recordada_en IS NULL OR strftime('%Y-%m-%dT%H:%M:%fZ', recordada_en) IS recordada_en),

  -- El derecho de rectificacion: cuando se corrigieron sus datos de identificacion.
  rectificada_en     TEXT CHECK (rectificada_en IS NULL OR strftime('%Y-%m-%dT%H:%M:%fZ', rectificada_en) IS rectificada_en),

  UNIQUE (anio, correlativo),
  CHECK (anio = CAST(strftime('%Y', registrada_en, '-5 hours') AS INTEGER)),
  CHECK ((tipo_documento = 'DNI' AND length(numero_documento) = 8 AND numero_documento NOT GLOB '*[^0-9]*')
      OR (tipo_documento = 'CE' AND length(numero_documento) BETWEEN 6 AND 12 AND numero_documento NOT GLOB '*[^A-Z0-9]*')),
  -- Quince dias habiles son al menos 19 dias de calendario, y diez, al menos 12. El
  -- techo es holgado: lo que se busca es que un calculo roto no se guarde.
  CHECK (julianday(fecha_limite) - julianday(date(registrada_en, '-5 hours')) BETWEEN 19 AND 45),
  CHECK (julianday(fecha_recordatorio) - julianday(date(registrada_en, '-5 hours')) BETWEEN 12 AND 38),
  CHECK (fecha_recordatorio < fecha_limite),
  CHECK (fecha_respuesta IS NULL OR (observaciones IS NOT NULL AND fecha_respuesta >= date(registrada_en, '-5 hours')))
) STRICT;

-- EL NUMERO LO DA LA BASE. Quien inserta calcula el siguiente en la misma sentencia, y
-- esta guarda rechaza cualquier otro. La sentencia entera es atomica.
CREATE TRIGGER hojas_numero_siguiente BEFORE INSERT ON hojas
  WHEN NEW.correlativo IS NOT COALESCE((SELECT ultimo FROM correlativos WHERE anio = NEW.anio), 0) + 1
  BEGIN SELECT RAISE(ABORT, 'el numero de una hoja es el siguiente de su año'); END;

CREATE TRIGGER hojas_numero_avanza AFTER INSERT ON hojas
  BEGIN
    INSERT INTO correlativos (anio, ultimo) SELECT NEW.anio, 1 WHERE NEW.correlativo = 1;
    UPDATE correlativos SET ultimo = NEW.correlativo WHERE anio = NEW.anio AND NEW.correlativo > 1;
  END;

CREATE TRIGGER correlativos_nace_con_su_hoja BEFORE INSERT ON correlativos
  WHEN NEW.ultimo <> 1
    OR EXISTS (SELECT 1 FROM correlativos WHERE anio = NEW.anio)
    OR NOT EXISTS (SELECT 1 FROM hojas WHERE anio = NEW.anio AND correlativo = 1)
  BEGIN SELECT RAISE(ABORT, 'el correlativo solo avanza con una hoja'); END;

CREATE TRIGGER correlativos_avanza_con_su_hoja BEFORE UPDATE ON correlativos
  WHEN NEW.anio <> OLD.anio OR NEW.ultimo <> OLD.ultimo + 1
    OR NOT EXISTS (SELECT 1 FROM hojas WHERE anio = NEW.anio AND correlativo = NEW.ultimo)
  BEGIN SELECT RAISE(ABORT, 'el correlativo solo avanza con una hoja'); END;

CREATE TRIGGER correlativos_sin_delete BEFORE DELETE ON correlativos
  BEGIN SELECT RAISE(ABORT, 'el correlativo no se borra'); END;

-- UNA HOJA NACE SIN RESPUESTA NI AVISOS, Y `REPLACE` NO LA PISA.
CREATE TRIGGER hojas_nace_limpia BEFORE INSERT ON hojas
  WHEN NEW.observaciones IS NOT NULL OR NEW.fecha_respuesta IS NOT NULL OR NEW.avisada_en IS NOT NULL
    OR NEW.recordada_en IS NOT NULL OR NEW.rectificada_en IS NOT NULL
  BEGIN SELECT RAISE(ABORT, 'una hoja nace sin respuesta ni avisos'); END;

CREATE TRIGGER hojas_sin_reemplazo BEFORE INSERT ON hojas
  WHEN NEW.id IS NOT NULL AND EXISTS (SELECT 1 FROM hojas WHERE id = NEW.id)
  BEGIN SELECT RAISE(ABORT, 'una hoja no se reemplaza'); END;

-- LO REGISTRADO NO SE MODIFICA. Quedan fuera la respuesta, los avisos y la
-- rectificacion, que son lo unico que cambia despues.
CREATE TRIGGER hojas_no_se_modifica
  BEFORE UPDATE OF id, anio, correlativo, registrada_en, fecha_recordatorio, fecha_limite,
                   bien, bien_nombre, bien_tipo, monto_centimos, descripcion,
                   tipo, detalle, pedido, declaracion, ip ON hojas
  BEGIN SELECT RAISE(ABORT, 'una hoja registrada no se modifica'); END;

-- Los datos de identificacion admiten rectificacion (Ley 29733), y solo si la misma
-- sentencia deja la fecha en que se hizo.
CREATE TRIGGER hojas_rectificacion_con_fecha
  BEFORE UPDATE OF nombre, tipo_documento, numero_documento, domicilio, telefono, email, apoderado ON hojas
  WHEN NEW.rectificada_en IS NULL OR NEW.rectificada_en IS OLD.rectificada_en
  BEGIN SELECT RAISE(ABORT, 'una rectificacion lleva su fecha'); END;

-- Una marca de aviso se pone una vez: ni se quita ni se mueve.
CREATE TRIGGER hojas_aviso_una_vez BEFORE UPDATE OF avisada_en, recordada_en ON hojas
  WHEN (OLD.avisada_en IS NOT NULL AND NEW.avisada_en IS NOT OLD.avisada_en)
    OR (OLD.recordada_en IS NOT NULL AND NEW.recordada_en IS NOT OLD.recordada_en)
  BEGIN SELECT RAISE(ABORT, 'un aviso se marca una vez'); END;

-- LA CONSERVACION LA SOSTIENE LA BASE, y no quien borra.
CREATE TRIGGER hojas_se_conserva BEFORE DELETE ON hojas
  WHEN date('now', '-5 hours') <= date(OLD.registrada_en, '-5 hours', '+2 years')
  BEGIN SELECT RAISE(ABORT, 'una hoja se conserva al menos dos años'); END;

-- LO UNICO QUE LEE EL SCRIPT DE AVISO. Las dos vistas dan los cuatro datos permitidos y
-- ninguna otra columna: ahi no hay un dato del reclamante que se pueda escapar.
CREATE VIEW hojas_por_avisar AS
  SELECT numero, tipo, fecha_registro, fecha_limite FROM hojas
   WHERE avisada_en IS NULL;

CREATE VIEW hojas_por_recordar AS
  SELECT numero, tipo, fecha_registro, fecha_limite FROM hojas
   WHERE recordada_en IS NULL AND fecha_respuesta IS NULL
     AND date('now', '-5 hours') >= fecha_recordatorio;

-- Las que ya pasaron su plazo de conservacion, con la misma regla que la guarda.
CREATE VIEW hojas_vencidas AS
  SELECT numero, conservar_hasta, fecha_respuesta IS NOT NULL AS respondida FROM hojas
   WHERE date('now', '-5 hours') > conservar_hasta;
