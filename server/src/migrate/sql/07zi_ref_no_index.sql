-- the old order list's delivery panel finds a schedule by the order it names (Dspt_OrderNo)
CREATE INDEX IF NOT EXISTS vouchers_ref_no ON public.vouchers (company_id, type, ref_no);
