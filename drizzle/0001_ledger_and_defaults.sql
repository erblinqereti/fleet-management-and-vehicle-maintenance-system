CREATE VIEW "cost_ledger" AS
  SELECT 'expense'::text AS source, e.id AS source_id, e.vehicle_id, e.date, e.category, NULL::uuid AS maintenance_category_id, e.amount
  FROM expenses e
  UNION ALL
  SELECT 'maintenance', m.id, m.vehicle_id, m.service_date, x.category, m.category_id, x.amount
  FROM maintenance_records m
  JOIN maintenance_categories c ON c.id = m.category_id
  CROSS JOIN LATERAL (VALUES
    ('tires'::expense_category, CASE WHEN c.is_tires THEN m.total_cost ELSE 0 END),
    ('parts'::expense_category, CASE WHEN c.is_tires THEN 0 ELSE m.parts_cost END),
    ('labor'::expense_category, CASE WHEN c.is_tires THEN 0 ELSE m.labor_cost END),
    ('maintenance'::expense_category, CASE WHEN c.is_tires THEN 0 ELSE m.total_cost - m.parts_cost - m.labor_cost END)
  ) AS x(category, amount)
  WHERE m.status = 'completed' AND x.amount <> 0;
--> statement-breakpoint
ALTER TABLE maintenance_records
  ADD CONSTRAINT maintenance_costs_ck CHECK (parts_cost >= 0 AND labor_cost >= 0 AND total_cost >= parts_cost + labor_cost),
  ADD CONSTRAINT maintenance_completed_ck CHECK (status <> 'completed' OR (service_date IS NOT NULL AND mileage IS NOT NULL)),
  ADD CONSTRAINT maintenance_mileage_ck CHECK (mileage >= 0);
--> statement-breakpoint
ALTER TABLE expenses ADD CONSTRAINT expenses_amount_ck CHECK (amount > 0);
--> statement-breakpoint
ALTER TABLE mileage_logs ADD CONSTRAINT mileage_reading_ck CHECK (reading >= 0);
--> statement-breakpoint
ALTER TABLE service_intervals ADD CONSTRAINT service_intervals_ck CHECK (coalesce(interval_km, 1) > 0 AND coalesce(interval_months, 1) > 0);
--> statement-breakpoint
INSERT INTO maintenance_categories (name, is_repair, is_tires, applies_to_electric, sort_order) VALUES
  ('Engine oil replacement', false, false, false, 10),
  ('Oil filter replacement', false, false, false, 20),
  ('Air filter replacement', false, false, false, 30),
  ('Fuel filter replacement', false, false, false, 40),
  ('Cabin filter replacement', false, false, true, 50),
  ('Brake pads', false, false, true, 60),
  ('Brake discs', false, false, true, 70),
  ('Tires', false, true, true, 80),
  ('Battery', false, false, true, 90),
  ('Timing belt / timing chain', false, false, false, 100),
  ('Transmission service', false, false, true, 110),
  ('Coolant', false, false, true, 120),
  ('Brake fluid', false, false, true, 130),
  ('Suspension', true, false, true, 140),
  ('Engine repairs', true, false, false, 150),
  ('Transmission repairs', true, false, true, 160),
  ('Electrical repairs', true, false, true, 170),
  ('General inspection', false, false, true, 180),
  ('Other maintenance', false, false, true, 190);
--> statement-breakpoint
-- Starting values only. Admins change them under Settings, and each vehicle can override them.
INSERT INTO service_intervals (category_id, interval_km, interval_months)
SELECT c.id, v.km, v.months FROM (VALUES
  ('Engine oil replacement', 10000, 12),
  ('Oil filter replacement', 10000, 12),
  ('Air filter replacement', 30000, 24),
  ('Fuel filter replacement', 40000, NULL),
  ('Cabin filter replacement', 20000, 12),
  ('Timing belt / timing chain', 120000, 120),
  ('Brake fluid', NULL, 24),
  ('Coolant', NULL, 60),
  ('General inspection', NULL, 12)
) AS v(name, km, months) JOIN maintenance_categories c ON c.name = v.name;
