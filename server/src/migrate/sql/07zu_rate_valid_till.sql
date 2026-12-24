-- a published rate list can say until when it holds (e.g. 6 PM): after it, the apps take no saudas until the next list
ALTER TABLE daily_rate_lists ADD COLUMN IF NOT EXISTS valid_till timestamptz;
