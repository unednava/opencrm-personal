-- Soporte para abonos parciales en deudas con contactos.
ALTER TABLE debts ADD COLUMN paid_amount REAL NOT NULL DEFAULT 0;

-- Las deudas ya saldadas quedan con paid_amount igual a su monto total.
UPDATE debts SET paid_amount = amount WHERE status = 'settled' AND paid_amount = 0;
