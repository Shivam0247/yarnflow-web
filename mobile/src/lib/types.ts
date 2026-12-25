/** What the ERP sends the apps (server/src/services/portal.ts, salesApp.ts, dailyRates.ts) */

export type PortalAccount = { id: number; name: string; mcId: number; city: string | null; gstin: string | null; creditLimit: number; creditDays: number; status: string; companyName: string; groupId?: number | null; groupName?: string | null };

export type RateRow = {
  itemId: number; itemName: string; itemCode?: string | null; groupName?: string | null; brandId: number | null; brandName: string | null; grade: string | null;
  rate: number; gstRate?: number; itemType?: string | null; change: number | null; remark?: string | null;
  /** staff only (Sales app): the floor below which a sauda needs approval */
  minRate?: number | null;
};
export type RateList = { date: string | null; publishedAt?: string | null; note?: string | null; dharaExtra?: number; terms?: { vndDays: number; dharaDays: number }; rows: RateRow[] };

export type OsBill = { companyId?: number; companyName?: string; id: number; number: string; date: string; dueDate: string | null; amount?: number; pending: number; ageDays?: number; overdueDays: number; type?: string };

export type CustomerHome = {
  account: PortalAccount;
  outstanding: { total: number; overdue: number; dueSoon: number; net: number; oldestDays: number; bills: number };
  lastPayment: { date: string; amount: number } | null;
  pendingOrders: number;
  recentOrders: OrderRow[];
  rates: { date: string | null; count: number; top: RateRow[] };
};
export type OrderRow = { id: number; number: string; date: string; status: string; statusLabel: string; amount: number; qty: number; billed: number; pending: number; items: string | null; companyName: string; fromApp: boolean; reason: string | null; remark: string | null };
export type OrderDetail = {
  id: number; number: string; date: string; status: string; statusLabel: string; companyName: string; remark: string | null; amount: number; taxable: number; gst: number; qty: number; canCancel: boolean;
  lines: { itemName: string; brand: string | null; grade: string | null; qty: number; rate: number; amount: number; listRate: number | null }[];
  history: { action: string; reason: string | null; at: string }[];
  bills: { id: number; number: string; date: string; qty: number }[];
};
export type Outstanding = { total: number; overdue: number; dueSoon: number; onAccount: number; net: number; oldestDays: number; creditLimit: number; creditDays: number; bills: OsBill[] };
export type LedgerRow = { id: number; date: string; type: string | null; number: string | null; refNo: string | null; narration: string | null; debit: number; credit: number; qty: number; balance: number; balanceType: 'DR' | 'CR'; voucherId: number | null };
export type Ledger = {
  companyId: number; companyName: string; companies: { id: number; name: string }[];
  from: string; to: string; opening: number; openingType: 'DR' | 'CR'; closing: number; closingType: 'DR' | 'CR'; entries: LedgerRow[]; totalDebit: number; totalCredit: number;
};
export type BillRow = { id: number; number: string; date: string; amount: number; qty: number; companyName: string; pending: number; paid: boolean; ewbNo: string | null; lrNo: string | null; transporter: string | null };
export type QuoteLine = { itemId: number; itemName: string; brandId: number | null; brandName: string | null; grade: string | null; qty: number; listRate: number; rate: number; offer: boolean; belowFloor: boolean; gstRate: number; taxable: number; gst: number; amount: number };
export type Quote = { lines: QuoteLine[]; qty: number; taxable: number; gst: number; total: number; outstanding: number; creditLimit: number; overdue: number; reasons: string[] };
export type OrderLineIn = { itemId: number; brandId?: number | null; grade?: string | null; qty: number; rate?: number | null };

/* Sales app */
export type Company = { id: number; name: string; masterCompanyId: number | null; shortName: string | null; city: string | null; financialYears: { id: number; label: string; startDate: string; endDate: string; isLocked: boolean }[] };
export type StaffUser = { id: number; name: string; email: string; mobile: string | null; role: string; companies: Company[] };
export type Tag = { kind: 'offer' | 'limit' | 'overdue'; label: string };
export type QueueRow = {
  /** the rate per kg of the sauda (its first line) */
  rate?: number | null;
  id: number; number: string; date: string; partyId: number; partyName: string; city: string | null; mobile: string | null; qty: number; amount: number; fromApp: boolean; createdAt: string;
  summary: string; offer: number | null; listRate: number | null; overLimit: boolean; creditLimit: number; balance: number; overdue: number; overdueDays: number; tags: Tag[]; reasons: string | null;
};
export type FollowRow = { partyId: number; partyName: string; city: string | null; mobile: string | null; overdue: number; total: number; net: number; oldestDays: number; bills: number; lastPayment: unknown };
export type SalesHome = {
  userName: string; personName: string | null; mine: boolean; date: string; ratesLive?: boolean;
  approvals: { count: number; qty: number; amount: number; offers: number; overLimit: number; overdue: number; top: QueueRow[] };
  bookedToday: { count: number; qty: number; amount: number };
  overdue: { amount: number; parties: number; top: FollowRow[] };
  target: { month: string; monthLabel: string; targetKg: number; achievedKg: number; pct: number | null; toGoKg: number; daysLeft: number };
};
export type Review = {
  id: number; number: string; date: string; status: string; remark: string | null; qty: number; amount: number;
  lines: { itemId: number; itemName: string; brand: string | null; grade: string | null; qty: number; rate: number; amount: number; listRate: number | null; minRate: number | null; offer: boolean; belowFloor: boolean }[];
  party: { id: number; name: string; city: string | null; mobile: string | null; gstin: string | null; creditLimit: number; creditDays: number; status: string; balance: number; overdue: number; oldestDays: number; afterOrder: number; overLimit: boolean };
  lastBills: { date: string; number: string; qty: number; rate: number }[];
  history: { action: string; reason: string | null; at: string; userName: string | null }[];
};
export type PartyRow = { id: number; name: string; city: string | null; mobile: string | null; gstin: string | null; creditLimit: number; creditDays: number; status: string; balance: number };
export type PartyDetail = PartyRow & {
  email: string | null; address1: string | null; salesPerson: string | null; overdue: number; oldestDays: number;
  bills: { id: number; number: string; date: string; dueDate: string | null; pending: number; overdueDays: number }[];
  orders: { id: number; number: string; date: string; status: string; qty: number; amount: number; items: string | null }[];
  lastPayment: { date: string; amount: number } | null;
};
export type StockRow = { itemId: number; itemName: string; brand: string | null; grade: string | null; qty: number; reserved: number; free: number; pcs: number; lots: number; oldestDays: number; value?: number; rate?: number };
export type Stock = { asOn: string; rows: StockRow[]; totals: { qty: number; free: number; reserved: number }; showCost: boolean };
