-- speed: a party's bills (outstanding, payment follow-up, ageing) read straight from the index
CREATE INDEX IF NOT EXISTS vouchers_party_bills ON vouchers (party_id, type, date) INCLUDE (id, company_id, status, net_amount, ledger_period, carried_to_period);
