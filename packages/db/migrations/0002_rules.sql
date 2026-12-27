-- Uygulama kodunda hata olsa bile bozulmaması gereken iş kuralları.

-- 1) Aynı karavan aynı güne iki kez verilemez. Bitiş günü hariçtir: 8 Haziran'da
--    biten kiralamanın ardından 8 Haziran'da yenisi başlayabilir.
ALTER TABLE calendar_blocks ADD CONSTRAINT calendar_no_overlap
  EXCLUDE USING gist (listing_id WITH =, period WITH &&);
--> statement-breakpoint
ALTER TABLE price_rules ADD CONSTRAINT price_rules_no_overlap
  EXCLUDE USING gist (listing_id WITH =, period WITH &&);
--> statement-breakpoint

-- 2) Araç numarası onay anında sıradan verilir, sonra değişmez.
CREATE SEQUENCE vehicle_code_seq;
--> statement-breakpoint
CREATE FUNCTION vehicle_code_rules() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE n text;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.code IS NOT NULL THEN
    IF NEW.code IS DISTINCT FROM OLD.code THEN
      RAISE EXCEPTION 'Araç numarası değiştirilemez' USING ERRCODE = 'check_violation', CONSTRAINT = 'vehicles_code_immutable';
    END IF;
  ELSIF NEW.code IS NOT NULL THEN
    RAISE EXCEPTION 'Araç numarası elle verilemez' USING ERRCODE = 'check_violation', CONSTRAINT = 'vehicles_code_generated';
  ELSIF NEW.status = 'approved' THEN
    n := nextval('vehicle_code_seq')::text;
    NEW.code := 'KRV-' || lpad(n, greatest(4, length(n)), '0');
    NEW.approved_at := coalesce(NEW.approved_at, now());
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER vehicle_code_rules BEFORE INSERT OR UPDATE ON vehicles
  FOR EACH ROW EXECUTE FUNCTION vehicle_code_rules();
--> statement-breakpoint
CREATE FUNCTION vehicle_keep_coded() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.code IS NOT NULL THEN
    RAISE EXCEPTION 'Numara verilmiş araç silinemez' USING ERRCODE = 'check_violation', CONSTRAINT = 'vehicles_coded_kept';
  END IF;
  RETURN OLD;
END $$;
--> statement-breakpoint
CREATE TRIGGER vehicle_keep_coded BEFORE DELETE ON vehicles
  FOR EACH ROW EXECUTE FUNCTION vehicle_keep_coded();
--> statement-breakpoint

-- 3) Yalnızca onaylı aracın ve ödeme hesabı aktif sahibin ilanı yayınlanabilir.
CREATE FUNCTION listing_publish_rules() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'published' AND NOT EXISTS (
    SELECT 1 FROM vehicles v JOIN payout_accounts p ON p.owner_id = v.owner_id
    WHERE v.id = NEW.vehicle_id AND v.status = 'approved' AND p.active
  ) THEN
    RAISE EXCEPTION 'İlan için onaylı araç ve aktif ödeme hesabı gerekir' USING ERRCODE = 'check_violation', CONSTRAINT = 'listings_publish_ready';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER listing_publish_rules BEFORE INSERT OR UPDATE OF status, vehicle_id ON listings
  FOR EACH ROW EXECUTE FUNCTION listing_publish_rules();
--> statement-breakpoint

-- 4) Kiralamanın sahibi, ilandaki aracın sahibidir.
CREATE FUNCTION booking_owner_rules() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM listings l JOIN vehicles v ON v.id = l.vehicle_id
    WHERE l.id = NEW.listing_id AND v.owner_id = NEW.owner_id
  ) THEN
    RAISE EXCEPTION 'Sahip, ilanın sahibi değil' USING ERRCODE = 'check_violation', CONSTRAINT = 'listing_owner_matches';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER booking_owner_rules BEFORE INSERT OR UPDATE OF listing_id, owner_id ON bookings
  FOR EACH ROW EXECUTE FUNCTION booking_owner_rules();
--> statement-breakpoint
CREATE TRIGGER conversation_owner_rules BEFORE INSERT OR UPDATE OF listing_id, owner_id ON conversations
  FOR EACH ROW EXECUTE FUNCTION booking_owner_rules();
--> statement-breakpoint
CREATE UNIQUE INDEX disputes_one_open ON disputes (booking_id) WHERE status = 'open';
--> statement-breakpoint
CREATE UNIQUE INDEX payments_one_live ON payments (booking_id) WHERE status <> 'failed';
--> statement-breakpoint

-- 5) Para: araç teslim edilmeden veya açık itiraz varken onay verilemez.
--    Kiralama satırı kilitlenir; aynı anda açılan itiraz arada kalamaz.
CREATE FUNCTION payment_approve_rules() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'approved' AND (TG_OP = 'INSERT' OR OLD.status <> 'approved') THEN
    PERFORM 1 FROM bookings WHERE id = NEW.booking_id FOR NO KEY UPDATE;
    IF NOT EXISTS (SELECT 1 FROM handovers WHERE booking_id = NEW.booking_id AND kind = 'pickup' AND confirmed_at IS NOT NULL) THEN
      RAISE EXCEPTION 'Araç teslim edilmeden ödeme onaylanamaz' USING ERRCODE = 'check_violation', CONSTRAINT = 'payments_need_pickup';
    END IF;
    IF EXISTS (SELECT 1 FROM disputes WHERE booking_id = NEW.booking_id AND status = 'open') THEN
      RAISE EXCEPTION 'Açık itiraz varken ödeme onaylanamaz' USING ERRCODE = 'check_violation', CONSTRAINT = 'payments_no_open_dispute';
    END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER payment_approve_rules BEFORE INSERT OR UPDATE OF status ON payments
  FOR EACH ROW EXECUTE FUNCTION payment_approve_rules();
--> statement-breakpoint
CREATE FUNCTION dispute_lock_booking() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM bookings WHERE id = NEW.booking_id FOR NO KEY UPDATE;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER dispute_lock_booking BEFORE INSERT ON disputes
  FOR EACH ROW EXECUTE FUNCTION dispute_lock_booking();
--> statement-breakpoint
CREATE FUNCTION payment_events_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Ödeme geçmişi değiştirilemez' USING ERRCODE = 'check_violation', CONSTRAINT = 'payment_events_append_only';
END $$;
--> statement-breakpoint
CREATE TRIGGER payment_events_append_only BEFORE UPDATE OR DELETE ON payment_events
  FOR EACH ROW EXECUTE FUNCTION payment_events_append_only();
--> statement-breakpoint

-- 6) İadelerin toplamı ödenen tutarı aşamaz.
CREATE FUNCTION refund_total_rules() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE paid integer; other bigint;
BEGIN
  IF NEW.status = 'failed' THEN RETURN NEW; END IF;
  SELECT amount INTO paid FROM payments WHERE id = NEW.payment_id FOR NO KEY UPDATE;
  SELECT coalesce(sum(amount), 0) INTO other FROM refunds
    WHERE payment_id = NEW.payment_id AND status <> 'failed' AND id <> NEW.id;
  IF other + NEW.amount > paid THEN
    RAISE EXCEPTION 'İade toplamı ödemeyi aşamaz' USING ERRCODE = 'check_violation', CONSTRAINT = 'refunds_within_payment';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER refund_total_rules BEFORE INSERT OR UPDATE ON refunds
  FOR EACH ROW EXECUTE FUNCTION refund_total_rules();
--> statement-breakpoint

-- 7) Yorumu yalnızca tamamlanmış kiralamanın kiracısı yazabilir.
CREATE FUNCTION review_rules() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM bookings b WHERE b.id = NEW.booking_id AND b.status = 'completed'
      AND b.renter_id = NEW.renter_id AND b.owner_id = NEW.owner_id AND b.listing_id = NEW.listing_id
  ) THEN
    RAISE EXCEPTION 'Yorum için tamamlanmış kiralama gerekir' USING ERRCODE = 'check_violation', CONSTRAINT = 'reviews_need_completed_booking';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER review_rules BEFORE INSERT OR UPDATE OF booking_id, renter_id, owner_id, listing_id ON reviews
  FOR EACH ROW EXECUTE FUNCTION review_rules();
--> statement-breakpoint

-- 8) Puan hem ilanın hem sahibin ortalamasına yansır.
CREATE FUNCTION refresh_ratings() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE l uuid; o uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN l := OLD.listing_id; o := OLD.owner_id;
  ELSE l := NEW.listing_id; o := NEW.owner_id; END IF;
  -- Aynı anda gelen iki yorum birbirini atlamasın diye önce satırlar kilitlenir.
  PERFORM 1 FROM owner_profiles WHERE user_id = o FOR NO KEY UPDATE;
  PERFORM 1 FROM listings WHERE id = l FOR NO KEY UPDATE;
  UPDATE owner_profiles SET rating_average = r.a, rating_count = r.c
    FROM (SELECT round(avg(rating), 2) a, count(*) c FROM reviews WHERE owner_id = o) r WHERE user_id = o;
  UPDATE listings SET rating_average = r.a, rating_count = r.c
    FROM (SELECT round(avg(rating), 2) a, count(*) c FROM reviews WHERE listing_id = l) r WHERE id = l;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER refresh_ratings AFTER INSERT OR DELETE OR UPDATE OF rating ON reviews
  FOR EACH ROW EXECUTE FUNCTION refresh_ratings();
