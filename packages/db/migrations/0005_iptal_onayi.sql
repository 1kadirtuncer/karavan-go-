-- Teslim kaydı yalnızca normal akışta şarttır. İptal veya yönetici kararı (refund_due dolu)
-- varsa sahibin payı teslim olmadan da onaylanabilir. Açık itiraz her durumda engeller.
CREATE OR REPLACE FUNCTION payment_approve_rules() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'approved' AND (TG_OP = 'INSERT' OR OLD.status <> 'approved') THEN
    PERFORM 1 FROM bookings WHERE id = NEW.booking_id FOR NO KEY UPDATE;
    IF NOT EXISTS (SELECT 1 FROM handovers WHERE booking_id = NEW.booking_id AND kind = 'pickup' AND confirmed_at IS NOT NULL)
       AND NOT EXISTS (SELECT 1 FROM bookings WHERE id = NEW.booking_id AND refund_due IS NOT NULL) THEN
      RAISE EXCEPTION 'Araç teslim edilmeden ödeme onaylanamaz' USING ERRCODE = 'check_violation', CONSTRAINT = 'payments_need_pickup';
    END IF;
    IF EXISTS (SELECT 1 FROM disputes WHERE booking_id = NEW.booking_id AND status = 'open') THEN
      RAISE EXCEPTION 'Açık itiraz varken ödeme onaylanamaz' USING ERRCODE = 'check_violation', CONSTRAINT = 'payments_no_open_dispute';
    END IF;
  END IF;
  RETURN NEW;
END $$;
