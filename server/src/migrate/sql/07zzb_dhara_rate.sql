-- Two payment terms on every rate: VND (pay in 1 day) at the list rate, Dhara (15 days) at the list rate plus this
-- difference per kg. Usually ₹1, sometimes ₹1.50: the office sets it with each day's list.
ALTER TABLE daily_rate_lists ADD COLUMN IF NOT EXISTS dhara_extra numeric(8,2) NOT NULL DEFAULT 1;
