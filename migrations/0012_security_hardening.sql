-- 0012_security_hardening.sql: protección antirréplica de códigos TOTP en inicio de sesión.
ALTER TABLE security_state ADD COLUMN last_totp_step INTEGER;
