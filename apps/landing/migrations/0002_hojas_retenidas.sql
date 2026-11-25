-- LA EXCEPCION A LA CONSERVACION (politica de privacidad, 2.2; Katsumi, 2026-11-24).
-- Pasados los dos años la hoja se elimina, salvo que siga pendiente un procedimiento
-- ante el INDECOPI u otra autoridad. En ese caso se conserva hasta que termine.
--
-- `retenida_desde` es la marca: el dia en que Katsumi la puso, a mano. La quita, con
-- NULL, cuando el procedimiento termina. El formulario y el script de aviso no la
-- tocan. No lleva el motivo ni el expediente: basta saber que la hoja esta retenida.
ALTER TABLE hojas ADD COLUMN retenida_desde TEXT
  CHECK (retenida_desde IS NULL
     OR (date(retenida_desde) IS retenida_desde AND retenida_desde >= date(registrada_en, '-5 hours')));

-- Como el plazo de dos años, la retencion la sostiene la base y no quien borra.
CREATE TRIGGER hojas_retenida_se_conserva BEFORE DELETE ON hojas
  WHEN OLD.retenida_desde IS NOT NULL
  BEGIN SELECT RAISE(ABORT, 'una hoja retenida no se elimina'); END;

-- Las retenidas siguen en la lista de vencidas, con su marca a la vista: si salieran,
-- nadie volveria a preguntar si el procedimiento ya termino.
DROP VIEW hojas_vencidas;
CREATE VIEW hojas_vencidas AS
  SELECT numero, conservar_hasta, fecha_respuesta IS NOT NULL AS respondida, retenida_desde FROM hojas
   WHERE date('now', '-5 hours') > conservar_hasta;
