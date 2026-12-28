/* eslint-disable */
// BillEntry — converted 1:1 from the YarnFlow design (BillEntry.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme, DcLink, sx } from '@/dc/runtime';
import { oldEntryKeys } from '@/dc/oldKeys';
import Assistant from '@/components/Assistant/Assistant';
import DateField from '@/components/DateField/DateField';
import Lookup from '@/components/Lookup/Lookup';
import Sidebar from '@/components/Sidebar/Sidebar';
import UploadDocument from '@/components/UploadDocument/UploadDocument';

import CSS from './BillEntry.css?raw';

/* ----- screen logic (same as the design) ----- */
/**
 * Sale bill and purchase bill — the old software's FrmPlySaleBill / FrmPlyPurchaseBill (trading), with the
 * fields, columns and keys of the old books YARN SALES TAX A/C (UMIYA) and YARN PURCHASE A/C NEW:
 *  Sale:     Book Name · Is TCS ? / Bill No · Bill Date · Delivery Party · Sales Person · Credit Days /
 *            Party Name · Agent · Pty.Group · Due Date / Item Selection / Tax Summary · Other Details · totals
 *  Purchase: Book Name · TCS Applicability / Entry No · Rec. Date · Delivery Party · Agent · D.O. No /
 *            Party Name · Inv No · Inv. Dt. · Sales Person · Cr. Days · Due Date / Item Selection /
 *            Remark · Tax Summary · Other Details · totals
 *  Purchase: Enter on Party Name → Pending Purchase Order List; the order line picked makes a row (item, brand,
 *            grade, lot, rate, order id / rate, GST) and fills Agent, Sales Person, Cr. Days, Delivery Party;
 *            then Delivery Party → Agent → D.O. No → Inv No (a supplier invoice already billed opens that bill:
 *            "Party Invoice No Already Exists") → Inv. Dt. → the grid. Enter on the last column of the last row
 *            asks "Do You Want To Add New Row?" (the next carton of the same order).
 *  Sale:     Enter on Bill No (or Party Name) → Pending Challan List: the dispatch schedules not yet billed; the
 *            lines picked make rows (rate less GST, as the bill the schedule makes) and fill the header.
 *  F2 saves, F3 opens the pending list again, Esc closes. After a new bill is saved the form is cleared for the next.
 */
/** where Enter goes, as the old FrmPlySaleBill / FrmPlyPurchaseBill with the book focus settings at their default
 *  ('None'). Sale: Book → Bill No (Enter: Pending Challan List → Bill Date) → Party → Delivery Party → Agent → Sales
 *  Person → Credit Days → the grid's Item Name; after the grid Other Details, then Amount.(+)(-) → Net Amount → Remark
 *  → Save. Purchase: Book → Entry No → Rec. Date → Party (Enter: pending list → Delivery Party) → Agent → D.O. No →
 *  Inv No → Inv. Dt. → the grid's Item Name; Sales Person → Cr. Days → the grid; after the grid Other Details, then
 *  Remark → Save; Amount.(+)(-) → Net Amount → Save. */
// into the grid's Item Name; with no row yet a row is added and its item list opens (old {F4})
const GRID_ITEM = '=.items tbody tr:first-child [id$="-itemName"]|!grid';
const ENTER_MAP = {
  sale: JSON.stringify({ 'b-bk': 'b-no', 'b-tcs': 'b-pt', 'b-dt': 'b-pt', 'b-pt': 'b-dp', 'b-dp': 'b-ag', 'b-ag': 'b-sp', 'b-sp': 'b-cd', 'b-cd': GRID_ITEM,
    'b-cur': 'b-al', 'b-al': 'b-net', 'b-net': 'b-rm2', 'b-rm2': '@save' }),
  salertn: JSON.stringify({ 'b-bk': 'b-no', 'b-no': 'b-dt', 'b-tcs': 'b-pt', 'b-dt': 'b-pt', 'b-pt': 'b-dp', 'b-dp': 'b-ag', 'b-ag': 'b-sp', 'b-sp': 'b-cd', 'b-cd': GRID_ITEM,
    'b-cur': 'b-al', 'b-al': 'b-net', 'b-net': 'b-rm2', 'b-rm2': '@save' }),
  // old GENSAL: Enter on Bill No sets Inv No to it and goes to the date (TxtBillNo_KeyDown); no pending list on the party
  gensal: JSON.stringify({ 'b-bk': 'b-no', 'b-adv': 'b-no', 'b-no': 'b-dt', 'b-dt': 'b-pt', 'b-pt': 'b-dp', 'b-dp': 'b-ag', 'b-ag': 'b-do', 'b-do': 'b-inv', 'b-inv': 'b-idt', 'b-idt': GRID_ITEM,
    'b-sp': 'b-cd', 'b-cd': GRID_ITEM, 'b-cp': 'b-rm', 'b-rm': 'b-da', 'b-da': '@save', 'b-al': 'b-net', 'b-net': '@save' }),
  genpur: JSON.stringify({ 'b-bk': 'b-no', 'b-adv': 'b-no', 'b-dt': 'b-pt', 'b-pt': 'b-dp', 'b-dp': 'b-ag', 'b-ag': 'b-do', 'b-do': 'b-inv', 'b-inv': 'b-idt', 'b-idt': GRID_ITEM,
    'b-sp': 'b-cd', 'b-cd': GRID_ITEM, 'b-cp': 'b-rm', 'b-rm': 'b-da', 'b-da': '@save', 'b-al': 'b-net', 'b-net': '@save' }),
  // old PURRTN: Enter on Bill No sets Inv No to it and goes to the bill date (TxtBillNo_KeyDown)
  purrtn: JSON.stringify({ 'b-bk': 'b-no', 'b-no': 'b-dt', 'b-dt': 'b-pt', 'b-pt': 'b-dp', 'b-dp': 'b-ag', 'b-ag': 'b-do', 'b-do': 'b-inv', 'b-inv': 'b-idt', 'b-idt': GRID_ITEM,
    'b-sp': 'b-cd', 'b-cd': GRID_ITEM, 'b-cp': 'b-rm', 'b-rm': '@save', 'b-al': 'b-net', 'b-net': '@save' }),
  purchase: JSON.stringify({ 'b-bk': 'b-no', 'b-dt': 'b-pt', 'b-pt': 'b-dp', 'b-dp': 'b-ag', 'b-ag': 'b-do', 'b-do': 'b-inv', 'b-inv': 'b-idt', 'b-idt': GRID_ITEM,
    'b-sp': 'b-cd', 'b-cd': GRID_ITEM, 'b-cp': 'b-rm', 'b-rm': '@save', 'b-al': 'b-net', 'b-net': '@save' })
};
const K = {
  sale: { slug: 'sale-bills', vt: 'SALE_BILL', reg: 'SaleBillList', regLabel: 'Sale bill register', page: 'Dispatch', openKey: 'yf-open-sb', side: 'receivable', sideKey: 'disp', title: 'Sale Bill', pick: 'Pending Challan List', newT: 'New sale bill' },
  // old FrmPlySaleBill with Ftype 'SALRTN' (Sale Return Bill): the sale form; the party's sale bills are picked from
  // the Sales Bill List (Enter on Party Name, the return books being Bok_SalRtnBasedOn 'BILL')
  // old FrmPlyPurchaseBill with Ftype 'GENPUR' (General Purchase Bill): the purchase form with Advance Settings and the
  // Debit Account; a book of type ImportTranPurInGenPur lists the transpoter's purchase bills on Enter on Party Name
  genpur: { slug: 'general-purchases', vt: 'GENERAL_PURCHASE', reg: 'GeneralPurchaseList', regLabel: 'General purchase register', page: 'GeneralPurchaseView', openKey: 'yf-view-gp', side: 'payable', sideKey: 'gp', title: 'General Purchase Bill', pick: 'Pending Purchase Bill List For Selected Transpoter', newT: 'New general purchase' },
  // old FrmPlyPurchaseBill with Ftype 'GENSAL' (General Sale Bill): the purchase form with Advance Settings and the
  // account (captioned Credit Account), Rec. Date captioned Sale Date; the books are GerPurWise
  gensal: { slug: 'general-sales', vt: 'GENERAL_SALE', reg: 'GeneralSaleList', regLabel: 'General sale register', page: 'GeneralSaleView', openKey: 'yf-view-gs', side: 'receivable', sideKey: 'gs', title: 'General Sale Bill', pick: '', newT: 'New general sale' },
  salertn: { slug: 'sale-returns', vt: 'SALE_RETURN', reg: 'SaleReturnList', regLabel: 'Sale return register', page: 'SaleReturnView', openKey: 'yf-view-sr', side: 'receivable', sideKey: 'sr', title: 'Sale Return Bill', pick: 'Sales Bill List', newT: 'New sale return' },
  // old FrmPlyPurchaseBill with Ftype 'PURRTN' (Purchase Return Bill): the purchase form; Enter on Party Name lists the
  // party's purchase bill lines not returned yet (FrmItemSelection PURRTN, the YarnWise return books)
  purrtn: { slug: 'purchase-returns', vt: 'PURCHASE_RETURN', reg: 'PurchaseReturnList', regLabel: 'Purchase return register', page: 'PurchaseReturnView', openKey: 'yf-view-pr', side: 'payable', sideKey: 'pr', title: 'Purchase Return Bill', pick: 'Pending GRN Challan List', newT: 'New purchase return' },
  // old FrmPlyPurchaseBill Ftype GENSALRTN / GENPURRTN (General Sale / Purchase Return Bill): the general sale / purchase
  // form turned round; Rec. Date captioned Sal Rtn Date for the sale return, Entry No = Inv No as on a purchase return
  gensalrtn: { slug: 'general-sale-returns', vt: 'GENERAL_SALE_RETURN', reg: 'GeneralSaleReturnList', regLabel: 'General sale return register', page: 'GeneralSaleReturnView', openKey: 'yf-view-gsr', side: 'receivable', sideKey: 'gsr', title: 'General Sale Return Bill', pick: '', newT: 'New general sale return' },
  genpurrtn: { slug: 'general-purchase-returns', vt: 'GENERAL_PURCHASE_RETURN', reg: 'GeneralPurchaseReturnList', regLabel: 'General purchase return register', page: 'GeneralPurchaseReturnView', openKey: 'yf-view-gpr', side: 'payable', sideKey: 'gpr', title: 'General Purchase Return Bill', pick: '', newT: 'New general purchase return' },
  purchase: { slug: 'purchase-bills', vt: 'PURCHASE_BILL', reg: 'PurchaseBillList', regLabel: 'Purchase bill register', page: 'PurchaseBill', openKey: 'yf-open-pb', side: 'payable', sideKey: 'pb', title: 'Purchase Bill', pick: 'Pending Purchase Order List', newT: 'New purchase bill' }
};
// grid columns of the old books (saved layouts of BOK32 / BOK31), in their order. e: editable; t: total in the footer
const COLS = {
  sale: [
    ['itemCode', 'Item Id'], ['itemName', 'Item Name', 'item'], ['purchaseRef', 'Purchase Id'], ['brand', 'Brand', 'e', 124], ['purchaseInvNo', 'Pur Inv No'], ['hsn', 'HSN Code'],
    ['grade', 'Grade', 'e', 70], ['unit', 'Unit'], ['remark1', 'Remark', 'e', 120], ['challanNo', 'Challan No', 'e', 130], ['challanDate', 'Challan Date', 'd', 96], ['lotNo', 'Lot No', 'e', 80],
    ['pcs', 'Cartoon', 'n', 64, 0], ['cops', 'Cops', 'n', 64, 0], ['qty', 'Weight', 'n', 96, 3], ['rate', 'Rate', 'n', 86], ['basic', 'Basic Amt', 'c', 0, 2], ['discPct', 'Dis(%)', 'n', 56],
    ['disc', 'Dis(Rs.)', 'c', 0, 2], ['freightPct', 'Freight(%)', 'n', 66], ['freightAmt', 'Freight(Rs)', 'n', 76, 2], ['insurancePct', 'Insurance Per', 'n', 66], ['insAmt', 'Insurance Amt', 'n', 76, 2],
    ['taxable', 'Taxable Amt', 'c', 0, 2], ['igstP', 'IGST(%)', 'c'], ['igst', 'IGST.(Rs)', 'c', 0, 2], ['cgstP', 'CGST(%)', 'c'], ['cgst', 'CGST(Rs)', 'c', 0, 2], ['sgstP', 'SGST(%)', 'c'],
    ['sgst', 'SGST(Rs)', 'c', 0, 2], ['tcsP', 'TCS(%)', 'c'], ['tcs', 'TCS(Rs)', 'c', 0, 2], ['boxType', 'Box/Pallet', 'e', 90], ['godownId', 'Godown', 'g', 110], ['bomId', 'B.O.M. Id', 'c'],
    ['amount', 'Amount', 'c', 0, 2]
  ],
  // the return books (BOK20 …) have no saved layout: the old built-in order of a YarnWise book (YarnWiseColumnSetting)
  salertn: [
    ['itemCode', 'Item Id'], ['itemName', 'Item Name', 'item'], ['purchaseRef', 'Purchase Id'], ['brand', 'Brand', 'e', 124], ['purchaseInvNo', 'Pur Inv No'], ['grade', 'Grade', 'e', 70],
    ['hsn', 'HSN Code'], ['unit', 'Unit'], ['remark1', 'Remark', 'e', 120], ['challanNo', 'Challan No', 'e', 130], ['challanDate', 'Challan Date', 'd', 96], ['lotNo', 'Lot No', 'e', 80],
    ['pcs', 'Cartoon', 'n', 64, 0], ['cops', 'Cops', 'n', 64, 0], ['qty', 'Weight', 'n', 96, 3], ['rate', 'Rate', 'n', 86], ['basic', 'Basic Amt', 'c', 0, 2], ['discPct', 'Dis(%)', 'n', 56],
    ['disc', 'Dis(Rs.)', 'c', 0, 2], ['freightPct', 'Freight(%)', 'n', 66], ['freightAmt', 'Freight(Rs)', 'n', 76, 2], ['insurancePct', 'Insurance Per', 'n', 66], ['insAmt', 'Insurance Amt', 'n', 76, 2],
    ['taxable', 'Taxable Amt', 'c', 0, 2], ['igstP', 'IGST(%)', 'c'], ['igst', 'IGST.(Rs)', 'c', 0, 2], ['cgstP', 'CGST(%)', 'c'], ['cgst', 'CGST(Rs)', 'c', 0, 2], ['sgstP', 'SGST(%)', 'c'],
    ['sgst', 'SGST(Rs)', 'c', 0, 2], ['tcsP', 'TCS(%)', 'c'], ['tcs', 'TCS(Rs)', 'c', 0, 2], ['boxType', 'Box/Pallet', 'e', 90], ['godownId', 'Godown', 'g', 110], ['bomId', 'B.O.M. Id', 'c'],
    ['amount', 'Amount', 'c', 0, 2]
  ],
  // the general purchase book's saved layout (PurchaseForm/BOK067): Qty. and Weight apart, Cess, Detention, Other Charges,
  // Calculate On (never used in the old entries) and the order columns
  genpur: [
    ['itemCode', 'Item Code'], ['itemName', 'Item Name', 'item'], ['brand', 'Brand', 'e', 124], ['grade', 'Grade', 'e', 70], ['hsn', 'HSN Code'], ['unit', 'Unit'], ['lrNo', 'L.R. No.', 'e', 110],
    ['remark1', 'Remark', 'e', 120], ['challanNo', 'Challna No', 'e', 130], ['challanDate', 'Challan Date', 'd', 96], ['lotNo', 'Lot No', 'e', 80], ['pcs', 'Cartoon', 'n', 64, 0], ['cops', 'Cops', 'n', 64, 0],
    ['qty', 'Qty.', 'n', 96, 3], ['weight', 'Weight', 'n', 96, 3], ['rate', 'Rate', 'n', 86], ['basic', 'Basic Amt', 'c', 0, 2], ['discPct', 'Dis(%)', 'n', 56], ['disc', 'Dis(Rs)', 'c', 0, 2],
    ['freightPct', 'Frieght(%)', 'n', 66], ['freightAmt', 'Frieght(Rs)', 'n', 76, 2], ['taxable', 'Taxable Amt', 'c', 0, 2], ['igstP', 'IGST(%)', 'c'], ['igst', 'IGST(Rs)', 'c', 0, 2],
    ['cgstP', 'CGST(%)', 'c'], ['cgst', 'CGST(Rs)', 'c', 0, 2], ['sgstP', 'SGST(%)', 'c'], ['sgst', 'SGST(Rs)', 'c', 0, 2], ['tcsP', 'TCS(%)', 'c'], ['tcs', 'TCS(Rs)', 'c', 0, 2],
    ['cessP', 'Cess(%)', 'c'], ['cess', 'Cess(Rs)', 'c', 0, 2], ['detention', 'Detention', 'c'], ['otherChrg', 'Other Charges', 'c'], ['calOn', 'Calculate On', 'c'],
    ['boxType', 'Box/Pallet', 'e', 90], ['orderNo', 'Order Id', 'c'], ['orderRate', 'Order Rate', 'c'], ['amount', 'Amount', 'c', 0, 2]
  ],
  // the GerPurWise books have no saved layout: the old GenPurWiseColumnSetting order (Thikness captioned Challna No)
  gensal: [
    ['itemCode', 'Item Code'], ['itemName', 'Item Name', 'item'], ['hsn', 'HSN Code', 'e', 90], ['unit', 'Unit'], ['remark1', 'Remark', 'e', 120], ['challanNo', 'Challna No', 'e', 130],
    ['challanDate', 'Challan Date', 'd', 96], ['qty', 'Qty.', 'n', 96, 3], ['rate', 'Rate', 'n', 86], ['basic', 'Basic Amt', 'c', 0, 2], ['discPct', 'Dis(%)', 'n', 56], ['disc', 'Dis(Rs)', 'c', 0, 2],
    ['freightPct', 'Frieght(%)', 'n', 66], ['freightAmt', 'Frieght(Rs)', 'n', 76, 2], ['taxable', 'Taxable Amt', 'c', 0, 2], ['igstP', 'IGST(%)', 'c'], ['igst', 'IGST(Rs)', 'c', 0, 2],
    ['cgstP', 'CGST(%)', 'c'], ['cgst', 'CGST(Rs)', 'c', 0, 2], ['sgstP', 'SGST(%)', 'c'], ['sgst', 'SGST(Rs)', 'c', 0, 2], ['tcsP', 'TCS(%)', 'c'], ['tcs', 'TCS(Rs)', 'c', 0, 2],
    ['cessP', 'Cess(%)', 'c'], ['cess', 'Cess(Rs)', 'c', 0, 2], ['amount', 'Amount', 'c', 0, 2]
  ],
  // the return book's saved layout (PurchaseForm/BOK24): no Insurance and no Box/Pallet, Cess before TCS, Detention and
  // Other Charges, the order columns (blank on a return)
  purrtn: [
    ['itemCode', 'Item Code'], ['itemName', 'Item Name', 'item'], ['brand', 'Brand', 'e', 124], ['grade', 'Grade', 'e', 70], ['hsn', 'HSN Code'], ['unit', 'Unit'], ['lrNo', 'L.R. No.', 'e', 110],
    ['remark1', 'Remark', 'e', 120], ['challanNo', 'Challna No', 'e', 130], ['challanDate', 'Challan Date', 'd', 96], ['lotNo', 'Lot No', 'e', 80], ['pcs', 'Cartoon', 'n', 64, 0], ['cops', 'Cops', 'n', 64, 0],
    ['qty', 'Weight', 'n', 96, 3], ['rate', 'Rate', 'n', 86], ['basic', 'Basic Amt', 'c', 0, 2], ['discPct', 'Dis(%)', 'n', 56], ['disc', 'Dis(Rs)', 'c', 0, 2], ['freightPct', 'Frieght(%)', 'n', 66],
    ['freightAmt', 'Frieght(Rs)', 'n', 76, 2], ['taxable', 'Taxable Amt', 'c', 0, 2], ['igstP', 'IGST(%)', 'c'], ['igst', 'IGST(Rs)', 'c', 0, 2], ['cgstP', 'CGST(%)', 'c'], ['cgst', 'CGST(Rs)', 'c', 0, 2],
    ['sgstP', 'SGST(%)', 'c'], ['sgst', 'SGST(Rs)', 'c', 0, 2], ['cessP', 'Cess(%)', 'c'], ['cess', 'Cess(Rs)', 'c', 0, 2], ['tcsP', 'TCS(%)', 'c'], ['tcs', 'TCS(Rs)', 'c', 0, 2],
    ['detention', 'Detention', 'c'], ['otherChrg', 'Other Charges', 'c'], ['orderNo', 'Order Id', 'c'], ['orderRate', 'Order Rate', 'c'], ['amount', 'Amount', 'c', 0, 2]
  ],
  purchase: [
    ['itemCode', 'Item Code'], ['itemName', 'Item Name', 'item'], ['brand', 'Brand', 'e', 124], ['grade', 'Grade', 'e', 70], ['hsn', 'HSN Code'], ['unit', 'Unit'], ['lrNo', 'L.R. No.', 'e', 110],
    ['remark1', 'Remark', 'e', 120], ['challanNo', 'Challna No', 'e', 130], ['challanDate', 'Challan Date', 'd', 96], ['lotNo', 'Lot No', 'e', 80], ['pcs', 'Cartoon', 'n', 64, 0], ['cops', 'Cops', 'n', 64, 0],
    ['qty', 'Weight', 'n', 96, 3], ['rate', 'Rate', 'n', 86], ['basic', 'Basic Amt', 'c', 0, 2], ['discPct', 'Dis(%)', 'n', 56], ['disc', 'Dis(Rs)', 'c', 0, 2], ['freightPct', 'Frieght(%)', 'n', 66],
    ['freightAmt', 'Frieght(Rs)', 'n', 76, 2], ['insurancePct', 'Insurance(%)', 'n', 66], ['insAmt', 'Insurance Amt', 'n', 76, 2], ['taxable', 'Taxable Amt', 'c', 0, 2], ['igstP', 'IGST(%)', 'c'],
    ['igst', 'IGST(Rs)', 'c', 0, 2], ['cgstP', 'CGST(%)', 'c'], ['cgst', 'CGST(Rs)', 'c', 0, 2], ['sgstP', 'SGST(%)', 'c'], ['sgst', 'SGST(Rs)', 'c', 0, 2], ['tcsP', 'TCS(%)', 'c'], ['tcs', 'TCS(Rs)', 'c', 0, 2],
    ['boxType', 'Box/Pallet', 'e', 90], ['orderNo', 'Order Id', 'c'], ['orderRate', 'Order Rate', 'c'], ['amount', 'Amount', 'c', 0, 2]
  ]
};
// the old pending lists
const PICK_COLS = {
  purchase: [
    { k: 'number', l: 'Order Id' }, { k: 'dt', l: 'Order Date' }, { k: 'partyName', l: 'Party Name' }, { k: 'partyGroup', l: 'Party Group' }, { k: 'itemName', l: 'Item Name' },
    { k: 'brand', l: 'Brand' }, { k: 'lotNo', l: 'Lot No' }, { k: 'grade', l: 'Grade' }, { k: 'qtyT', l: 'Ord. Qty', a: 'r', t: 'qty' }, { k: 'usedT', l: 'Pur. Qty', a: 'r', t: 'usedQty' },
    { k: 'pendT', l: 'Pending Qty', a: 'r', t: 'pendingQty' }, { k: 'rateT', l: 'Rate', a: 'r' }, { k: 'creditDays', l: 'Cr Days', a: 'r' }, { k: 'deliveryPartyName', l: 'Delivery Party' },
    { k: 'brokerName', l: 'Agent' }, { k: 'refNo', l: 'Supp. Ord. No' }, { k: 'remark', l: 'Remark' }
  ],
  sale: [
    { k: 'number', l: 'Challan No' }, { k: 'dt', l: 'Date' }, { k: 'partyName', l: 'Party Name' }, { k: 'deliveryPartyName', l: 'Delivery Party' }, { k: 'itemName', l: 'Item Name' },
    { k: 'brand', l: 'Brand' }, { k: 'lotNo', l: 'Lot No' }, { k: 'grade', l: 'Grade' }, { k: 'purchaseRef', l: 'Purchase Id' }, { k: 'purchaseInvNo', l: 'Pur Inv No' },
    { k: 'pcs', l: 'Cartoon', a: 'r', t: 'pcs', d: 0 }, { k: 'cops', l: 'Cops', a: 'r', t: 'cops', d: 0 }, { k: 'qtyT', l: 'Sch. Qty', a: 'r', t: 'qty' }, { k: 'usedT', l: 'Billed', a: 'r', t: 'usedQty' },
    { k: 'pendT', l: 'Pending Qty', a: 'r', t: 'pendingQty' }, { k: 'rateT', l: 'Rate', a: 'r' }, { k: 'orderNumber', l: 'Order No' }, { k: 'transporterName', l: 'Transpoter' }, { k: 'vehicleNo', l: 'Vehical No' }
  ],
  // old FrmItemSelection ImportTranspoterPurBillInGenPurchase ('Pending Purchase Bill List For Selected Transpoter')
  genpur: [
    { k: 'number', l: 'Bill No' }, { k: 'dt', l: 'Bill Date' }, { k: 'partyName', l: 'Party Name' }, { k: 'invNo', l: 'Inv No' }, { k: 'invDt', l: 'Inv Dt' },
    { k: 'netT', l: 'Net Amount', a: 'r' }, { k: 'brand', l: 'Brand Name' }, { k: 'wtT', l: 'Weight', a: 'r', t: 'weight' }, { k: 'challanNo', l: 'Challan No' }, { k: 'lotNo', l: 'Lot No' },
    { k: 'bookName', l: 'Book Name' }
  ],
  // old FrmItemSelection SaleBillList ("Sales Bill List - <party>"); Cops is hidden in TRADDING, Order No / Date are
  // blank in its query for a return
  salertn: [
    { k: 'number', l: 'Challan No' }, { k: 'dt', l: 'Challan Date' }, { k: 'partyName', l: 'Party Name' }, { k: 'deliveryPartyName', l: 'Delivery Party Name' }, { k: 'blankNo', l: 'Order No' },
    { k: 'blankDt', l: 'Order Date' }, { k: 'itemName', l: 'Item Name' }, { k: 'grade', l: 'Grade' }, { k: 'lotNo', l: 'Lot No' }, { k: 'pcs', l: 'PCS', a: 'r', t: 'pcs', d: 0 },
    { k: 'qtyT', l: 'Weight', a: 'r', t: 'qty' }, { k: 'rateT', l: 'Rate', a: 'r' }, { k: 'unit', l: 'Unit' }
  ],
  // old FrmItemSelection PURRTN (Yarnwisesetting): Purchase Id, its date (still captioned GRN Date), the purchase line's
  // challan as Grn No / Grn Date, the bill's invoice and net amount; Do No, Status, Book Name and Remark are not in its
  // query and stay blank. Qty shows the line's weight (the old PurS_Qty, a yarn line's quantity, was never filled).
  purrtn: [
    { k: 'number', l: 'Purchase Id' }, { k: 'dt', l: 'GRN Date' }, { k: 'partyName', l: 'Party Name' }, { k: 'partyCode', l: 'Party Code' }, { k: 'challanNo', l: 'Grn No' },
    { k: 'chDt', l: 'Grn Date' }, { k: 'invNo', l: 'Invoice No' }, { k: 'pcs', l: 'Pcs', a: 'r', t: 'pcs', d: 0 }, { k: 'qtyT', l: 'Qty', a: 'r', t: 'qty' }, { k: 'netT', l: 'Amount', a: 'r' },
    { k: 'creditDays', l: 'Crdays', a: 'r' }, { k: 'blankNo', l: 'Do No' }, { k: 'blankSt', l: 'Status' }, { k: 'blankBk', l: 'Book Name' }, { k: 'blankRm', l: 'Remark' }
  ],
  items: [{ k: 'code', l: 'Item Code' }, { k: 'name', l: 'Item Name' }, { k: 'hsn', l: 'HSN Code' }, { k: 'gstRate', l: 'Gst(%)', a: 'r' }, { k: 'unit', l: 'Unit Name' }]
};
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
const r3 = (x) => Math.round((Number(x) || 0) * 1000) / 1000;
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
function two(n) { return n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : ''); }
function three(n) { const h = Math.floor(n / 100), r = n % 100; return (h ? ONES[h] + ' Hundred' + (r ? ' ' : '') : '') + (r ? two(r) : ''); }
function words(x) {
  let n = Math.round(Math.abs(Number(x) || 0)); if (!n) return '';
  const parts = []; const cr = Math.floor(n / 1e7); n %= 1e7; const lk = Math.floor(n / 1e5); n %= 1e5; const th = Math.floor(n / 1000); n %= 1000;
  if (cr) parts.push(three(cr) + ' Crore'); if (lk) parts.push(two(lk) + ' Lakh'); if (th) parts.push(two(th) + ' Thousand'); if (n) parts.push(three(n));
  return 'Rupees ' + parts.join(' ') + ' Only';
}
let KEYSEQ = 1;
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { f: this.blank(), rows: [], note: '', err: false, busy: false, pl: null, cs: null }; }
  k() { return this.props.ret === '1' && this.isGen() ? K[this.kd() === 'gensal' ? 'gensalrtn' : 'genpurrtn'] : K[this.kd()]; }
  isGRet() { return this.props.ret === '1' && this.isGen(); }
  kd() { return ['purchase', 'genpur', 'gensal', 'salertn', 'purrtn'].includes(this.props.kind) ? this.props.kind : 'sale'; }
  /** a purchase (the purchase bill, or the general purchase — the same old form) */
  isPur() { return this.props.kind === 'purchase' || this.props.kind === 'genpur' || this.props.kind === 'purrtn' || this.props.kind === 'gensal'; }
  /** a general sale (old Ftype 'GENSAL'): the purchase form, but a sale — receivable, the party's TCS, no T.D.S. */
  isGS() { return this.props.kind === 'gensal'; }
  /** a purchase return (old Ftype 'PURRTN') */
  isPRet() { return this.props.kind === 'purrtn'; }
  /** a general purchase (old Ftype 'GENPUR') */
  isGen() { return this.props.kind === 'genpur' || this.props.kind === 'gensal'; }
  /** Advance Settings: Reverse Charges (no GST on the bill, as the old entries) */
  rcm() { return this.isGen() && this.state.f.advSettings === '1'; }
  /** a sale return (old Ftype 'SALRTN') */
  isRet() { return this.props.kind === 'salertn'; }
  api() { return typeof window !== 'undefined' && window.YF_API && window.YF_API.session ? window.YF_API : null; }
  go(h) { try { const a = document.createElement('a'); a.href = h; a.style.display = 'none'; document.body.appendChild(a); a.click(); a.remove(); } catch (e) {} }
  sfx() { return (this.props.theme ?? 'dark') === 'light' ? 'Light' : ''; }
  isView() { return this.props.mode === 'view'; }
  today() { const t = new Date(); const z = (n) => String(n).padStart(2, '0'); return z(t.getDate()) + '-' + z(t.getMonth() + 1) + '-' + t.getFullYear(); }
  // old CleareText: a new bill starts today; a purchase bill's Inv. Dt. is today too
  blank() { return { suppPoNo: '', suppPoDate: '', debitAccountId: '', advSettings: '0', tdsAccountId: '', tdsSection: '', bookId: '', number: '', date: this.today(), isTcs: '0', partyId: '', deliveryPartyId: '', brokerId: '', salesPersonId: '', creditDays: '', doNo: '', invNo: '', invDate: this.isPur() ? this.today() : '', millId: '', transporterId: '', lrNo: '', lrDate: '', vehicleNo: '', driverName: '', ewbNo: '', collectionPersonId: '', addLess: '', remark: '', qtyNoHsn: false, tdsRate: null,
    // the rest of the old sale Other Details
    tranDocNo: '', tranDocDate: '', driverLicense: '', orderNo: '', orderDate: '', adjBillNo: '', adjBillDate: '', parcels: '', poNo: '', godownCompanyId: '', haste: '', parcelNo: '',
    policyId: '', currency: '' }; }
  blankRow() { return { key: KEYSEQ++, godownId: '', bomId: '', itemId: null, itemCode: '', itemName: '', brand: '', grade: '', hsn: '', unit: '', lrNo: '', remark1: '', challanNo: '', challanDate: '', lotNo: '', pcs: '', cops: '', qty: '', weight: '', rate: '', discPct: '', freightPct: '', freightAmt: '', fBy: 'per', insurancePct: '', insAmt: '', iBy: 'per', gstRate: '', boxType: '', sourceLineId: null, orderNo: '', orderRate: '', purchaseRef: '', purchaseInvNo: '', extra: null }; }

  componentDidMount() {
    try { const b = JSON.parse(window.localStorage.getItem('yf-back') || 'null'); if (b && b.href) this.setState({ back: b }); } catch (e) {}
    try { const fl = window.localStorage.getItem('yf-flash'); if (fl) { window.localStorage.removeItem('yf-flash'); this.setState({ note: fl }); } } catch (e) {}
    this.onKeys = (e) => this.globalKey(e);
    this.onEnterAct = (e) => { if (e.detail && e.detail.name === 'grid' && !this.state.rows.length) this.setState({ rows: [this.blankRow()] }, () => this.openItems(0)); };
    try { document.addEventListener('yf-enter', this.onEnterAct); } catch (e) {}
    try { window.addEventListener('keydown', this.onKeys); } catch (e) {}
    this.init();
    if (!this.isView()) { setTimeout(() => this.focusId(this.isPur() ? 'b-pt' : 'b-no'), 300); return; }
    const rd = () => { try { const raw = window.localStorage.getItem(this.k().openKey); if (raw && raw !== this._raw) { this._raw = raw; this.openRec(JSON.parse(raw)); } } catch (e) {} };
    this._rd = rd; rd(); this._iv = setInterval(rd, 700);
    try { window.addEventListener('storage', rd); window.addEventListener('focus', rd); } catch (e) {}
  }
  componentDidUpdate() { this.loadCredit(); }
  componentWillUnmount() { clearInterval(this._iv); try { window.removeEventListener('keydown', this.onKeys); document.removeEventListener('yf-enter', this.onEnterAct); window.removeEventListener('storage', this._rd); window.removeEventListener('focus', this._rd); } catch (e) {} }

  async init() {
    const api = this.api(); if (!api) return;
    try {
      const lk = await api.lookups();
      const vt = this.k().vt;
      const book = lk.books.find((b) => b.voucherType === vt && b.isDefault) || lk.books.find((b) => b.voucherType === vt);
      // from the state as it is then (a record opened meanwhile keeps its fields)
      this.setState((st) => ({ lk, f: { ...st.f, bookId: st.f.bookId || (book ? String(book.id) : '') } }));
      if (!this.isView()) this.peekNumber(book ? book.id : null);
    } catch (e) { this.setState({ note: api.message(e), err: true }); }
  }
  async peekNumber(bookId) {
    const api = this.api(); if (!api) return;
    try { const nx = await api.get('/vouchers/' + this.k().slug + '/next-number', bookId ? { bookId } : undefined); this.setState({ nextNo: nx.number }); if ((this.isPRet() || this.isGS() || this.isGRet()) && !this.state.doc && (!this.state.f.invNo || this.state.f.invNo === this._autoInv)) { this._autoInv = nx.number; this.setF({ invNo: nx.number }); } } catch (e) {}
  }
  async openRec(rec) {
    const api = this.api(); if (!api || !rec || !rec.id) return;
    try { const d = await api.get('/vouchers/' + this.k().slug + '/' + rec.id); this.fill(d); this.navList().then(() => this.setState({ navT: Date.now() })).catch(() => {}); } catch (e) { this.setState({ note: api.message(e), err: true }); }
  }
  /** the bills of the book chosen on the screen, one row a bill */
  /** the register (Show Records) */
  regPage() { return this.k().reg + this.sfx() + '.dc.html'; }
  /** where |< < > >| looks and opens */
  navSpec() { const k = this.k(); return { slug: k.slug, view: k.openKey, viewPage: k.page }; }

  /* ------------------------------------- |< < > >| through the records of the book chosen on the screen (old bar) */
  openId(id, no) {
    const S = this.navSpec();
    try { window.localStorage.setItem(S.view, JSON.stringify({ t: Date.now(), id, no })); } catch (e) {}
    if (this.isView()) { this._raw = null; this._rd && this._rd(); } else this.go(S.viewPage + this.sfx() + '.dc.html');
  }
  async navList() {
    const api = this.api(); const S = this.navSpec(); const bookId = String(this.state.f.bookId || '');
    if (!api) return [];
    if (this._nav && this._nav.bookId === bookId && Date.now() - this._nav.t < 60000) return this._nav.list;
    const r = await api.get('/vouchers/' + S.slug, { view: 'nav', bookId: bookId || undefined, pageSize: 100000 });
    const list = (r.data || []).map((x) => ({ id: x.id, number: x.number, date: String(x.date).slice(0, 10) })).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : String(a.number).localeCompare(String(b.number), 'en', { numeric: true }) || a.id - b.id));
    this._nav = { bookId, t: Date.now(), list };
    return list;
  }
  async navGo(to) {
    const api = this.api(); if (!api) return;
    try {
      const list = await this.navList(); if (!list.length) return;
      const cur = this.state.doc ? list.findIndex((x) => x.id === this.state.doc.id) : -1;
      const i = to === 'first' ? 0 : to === 'last' ? list.length - 1 : to === 'prev' ? (cur < 0 ? list.length - 1 : cur - 1) : cur < 0 ? -1 : cur + 1;
      if (i < 0 || i >= list.length) { this.setState({ note: to === 'next' ? 'This is the last one of the book' : 'This is the first one of the book', err: false }); return; }
      this.openId(list[i].id, list[i].number);
    } catch (e) { this.setState({ note: api.message(e), err: true }); }
  }
  /** Alt+H (the register, as Show Records), Ctrl+Home / PgUp / PgDn / End; true when the key was taken */
  srKey(e) {
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.code === 'KeyH' || e.key === 'h' || e.key === 'H')) { e.preventDefault(); this.go(this.regPage()); return true; }
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const to = { Home: 'first', PageUp: 'prev', PageDown: 'next', End: 'last' }[e.key];
      if (to) { e.preventDefault(); this.navGo(to); return true; }
    }
    return false;
  }
  srVals() {
    const st = this.state; const f = st.f;
    const nv = this._nav && this._nav.bookId === String(f.bookId || '') ? this._nav.list : null;
    const at = nv && st.doc ? nv.findIndex((x) => x.id === st.doc.id) : -1;
    return { nav: { first: () => this.navGo('first'), prev: () => this.navGo('prev'), next: () => this.navGo('next'), last: () => this.navGo('last'), off: !this.api(),
      pos: at >= 0 ? (at + 1).toLocaleString('en-IN') + ' / ' + nv.length.toLocaleString('en-IN') : st.doc ? '' : 'New' } };
  }


  dmy(iso) { return iso ? String(iso).slice(0, 10).split('-').reverse().join('-') : ''; }
  iso(d) { const m = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(String(d || '').trim()); return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : null; }
  fill(d) {
    const s = (v) => (v === null || v === undefined ? '' : String(v));
    const nz = (v) => (Number(v) ? s(v) : '');
    const x = d.extra || {};
    const rows = (d.lines || []).map((l) => {
      const lx = l.extra || {};
      return { ...this.blankRow(), itemId: l.itemId || null, itemCode: s(l.itemCode), itemName: s(l.itemName || l.description), brand: s(l.brand), grade: s(l.grade), hsn: s(l.hsn), unit: s(l.unit),
        lrNo: s(l.lrNo), remark1: s(l.remark1), challanNo: s(l.challanNo), challanDate: this.dmy(l.challanDate), lotNo: s(l.lotNo), pcs: nz(l.pcs), cops: nz(l.cops), qty: s(l.qty), weight: l.weight === null || l.weight === undefined ? '' : s(l.weight), rate: s(l.rate),
        discPct: nz(l.discPct), gstRate: s(l.gstRate), boxType: s(lx.boxType), godownId: s(l.godownId), bomId: s(lx.bomId),
        // freight / insurance as saved: Rs a unit, or the amount typed (the old grid kept both: amount ÷ weight)
        ...this.byOf('f', l.qty, l.freightPct, l.freightAmount),
        ...this.byOf('i', this.insUnit(d.bookId) ? l.qty : ((Number(l.basicAmount) || 0) - (Number(l.discAmount) || 0)) / 100, l.insurancePct, l.insuranceAmount),
        // the order (purchase) or schedule (sale) line it was billed from — kept so the order / schedule stays billed
        sourceLineId: l.sourceLineId || l.orderLineId || null, orderNo: s(l.orderNumber || lx.orderId), orderRate: s(lx.orderRate), purchaseRef: s(l.purchaseRef), purchaseInvNo: s(l.purchaseInvNo),
        extra: lx, saved: { basic: Number(l.basicAmount) || (Number(l.taxableAmount) ? r2((Number(l.qty) || 0) * (Number(l.rate) || 0)) : 0), disc: Number(l.discAmount) || 0, freight: Number(l.freightAmount) || 0, ins: Number(l.insuranceAmount) || 0,
          taxable: Number(l.taxableAmount) || 0, igst: Number(l.igstAmount) || 0, cgst: Number(l.cgstAmount) || 0, sgst: Number(l.sgstAmount) || 0, tcs: Number(l.tcsAmount) || 0, amount: Number(l.amount) || 0, g: Number(l.gstRate) || 0 } };
    });
    const sumRows = rows.reduce((a, r) => a + r.saved.amount, 0);
    const odd = Math.abs(sumRows + (Number(d.tcsAmount) || 0) + (Number(d.addLess) || 0) + (Number(d.roundOff) || 0) - (Number(d.netAmount) || 0)) > 1
      || rows.some((r) => r.saved.amount && !r.saved.basic);
    this.setState({
      doc: d, pl: null, rows, dirty: false, odd,
      note: odd ? 'This bill came from the old software with its own totals (shown). Saving it works the amounts out again from the rows.' : this.state.note, err: false,
      f: { bookId: s(d.bookId), number: s(d.number), date: this.dmy(d.date), isTcs: d.isTcs || Number(d.tcsAmount) ? '1' : '0', partyId: s(d.partyId), deliveryPartyId: s(d.deliveryPartyId),
        brokerId: s(d.brokerId), salesPersonId: s(d.salesPersonId), creditDays: s(d.creditDays), doNo: s(d.doNo), invNo: s(d.refNo), invDate: this.dmy(d.refDate), millId: s(d.millId),
        transporterId: s(d.transporterId), lrNo: s(d.lrNo), lrDate: this.dmy(d.lrDate), vehicleNo: s(d.vehicleNo), driverName: s(d.driverName), ewbNo: s(d.ewbNo),
        collectionPersonId: s(d.collectionPersonId), addLess: Number(d.addLess) ? s(d.addLess) : '', remark: s(d.remark), qtyNoHsn: x.qtyNoHsn === '1', tdsRate: d.tdsRate != null ? Number(d.tdsRate) : null,
        tranDocNo: s(x.tranDocNo), tranDocDate: s(x.tranDocDate), driverLicense: s(x.driverLicense), orderNo: this.isPur() ? '' : s(d.refNo), orderDate: this.isPur() ? '' : this.dmy(d.refDate),
        adjBillNo: s(x.adjBillNo), adjBillDate: s(x.adjBillDate), suppPoNo: s(x.suppPoNo), suppPoDate: s(x.suppPoDate), parcels: Number(d.parcels) ? s(d.parcels) : '', poNo: s(x.poNo), godownCompanyId: s(x.godownCompanyId), haste: s(x.haste),
        parcelNo: s(x.parcelNo), policyId: s(x.policyId), currency: s(d.currency),
        // general purchase: the debit account of its lines, Reverse Charges (old Pur_AdvSettings / GST type RCM)
        debitAccountId: s(((d.lines || []).find((l) => l.accountId) || {}).accountId), advSettings: d.reverseCharge || x.gstTranType === 'RCM' ? '1' : '0',
        tdsAccountId: s(x.tdsAccountId), tdsSection: s(x.tdsSection) }
    });
  }

  /* ---------------------------------------------------------------- lists for the dropdowns, built once per lookups */
  lkx(live, lk) {
    const bookId = this.state && this.state.f ? String(this.state.f.bookId || '') : '';
    const c = this._lkx; if (c && c.lk === lk && c.live === live && c.bookId === bookId) return c.v;
    const api = this.api(); const pur = this.isPur();
    // the old party lists (CreateParty / FillPartyList → UserPopupGridControl.LoadGrid):
    //  Sale:     Party Name — parties (P_Type Party) of the book's account groups, else of group 5 (Sundry Debtors) and the
    //            groups under it; Delivery Party — the same and the delivery parties (DelParty); Supplier — group 6 and under
    //  Purchase: Party Name — every party but transporters (P_Type <> TranParty) of the book's account groups (YARN PURCHASE
    //            A/C NEW: 51, 26), else of group 6 (Sundry Creditors) and under; Delivery Party — every party, delivery party
    //            and transporter
    const bk = live && bookId ? (lk.books || []).find((b) => String(b.id) === bookId) : null;
    const ag = bk && bk.accountGroups && bk.accountGroups.length ? new Set(bk.accountGroups) : null;
    const under = (root) => { const kids = new Map(); for (const g of live ? lk.accountGroups || [] : []) { if (g.parentId == null) continue; const a = kids.get(g.parentId); if (a) a.push(g.id); else kids.set(g.parentId, [g.id]); }
      const out = new Set([root]); const st = [root]; while (st.length) { for (const k of kids.get(st.pop()) || []) if (!out.has(k)) { out.add(k); st.push(k); } } return out; };
    const g5 = under(5), g6 = under(6);
    const pt = (a) => String(a.partyType || (['BANK', 'CASH', 'TAX', 'SALES', 'PURCHASE'].includes(a.kind) ? '' : 'Party')).toLowerCase();
    const acc = (live ? lk.ledgers || [] : []).filter((a) => pt(a));
    const inG = (a, dflt) => (ag ? ag.has(a.groupId) : dflt.has(a.groupId));
    const v = {
      partyCols: api ? api.partyCols(pur ? 'default' : 'order') : [{ k: 'name', l: 'Party Name', w: 260 }],
      millCols: api ? api.partyCols('default') : [{ k: 'name', l: 'Party Name', w: 260 }],
      personCols: [{ k: 'name', l: 'Name', w: 240 }, { k: 'code', l: 'Code', w: 96 }, { k: 'phone', l: 'Phone', w: 130 }, { k: 'city', l: 'City', w: 120 }],
      transCols: [{ k: 'name', l: 'Transporter', w: 250 }, { k: 'transporterId', l: 'Transporter ID', w: 150 }, { k: 'gstin', l: 'GST No', w: 150 }, { k: 'mobile', l: 'Mobile', w: 120 }],
      vehCols: [{ k: 'number', l: 'Vehical No', w: 180 }],
      parties: pur ? acc.filter((a) => pt(a) !== 'tranparty' && inG(a, g6)) : acc.filter((a) => pt(a) === 'party' && inG(a, g5)),
      delParties: pur ? acc.filter((a) => ['party', 'delparty', 'tranparty'].includes(pt(a))) : acc.filter((a) => (pt(a) === 'party' || pt(a) === 'delparty') && inG(a, g5)),
      suppliers: acc.filter((a) => (pt(a) === 'party' || pt(a) === 'delparty') && g6.has(a.groupId)),
      // general purchase Debit Account (old LookUpEditDebitAccount: PartyMst Where P_Type <> 'TranParty')
      debitAccounts: (live ? lk.ledgers || [] : []).filter((a) => String(a.partyType || '').toLowerCase() !== 'tranparty'),
      brokers: live ? lk.brokers || [] : [],
      // old: BrokerMst Brk_Type SALEPERSON, not blocked
      salesPersons: live ? (lk.salesPersons || []).filter((p) => p.role === 'SALES_PERSON' && !p.isBlocked) : [],
      collectors: live ? lk.collectionPersons || [] : [],
      // old Godown (BrokerMst GODOWN), Policy No (DescriptionMst SalPolicy), Currency; the line Godown (GodownMst)
      godownPersons: live ? lk.godownPersons || [] : [], policies: live ? lk.salePolicies || [] : [], currencies: live ? lk.currencies || [] : [],
      lineGodowns: live ? lk.godowns || [] : [], nameCols: [{ k: 'name', l: 'Name', w: 260 }, { k: 'code', l: 'Code', w: 100 }],
      transporters: live ? lk.transporters || [] : [], vehicles: live ? (lk.vehicles || []).filter((x) => x.number) : [],
      // old FillItemList: the book's item groups (all items when the book names none)
      items: live ? (lk.items || []).filter((i) => i.isActive !== false && (!bk || !bk.itemGroups || !bk.itemGroups.length || bk.itemGroups.includes(i.groupId))) : []
    };
    v.at = new Map((live ? lk.ledgers || [] : []).map((a) => [String(a.id), a]));
    v.vehBy = new Map(v.vehicles.map((x) => [String(x.number).trim().toUpperCase(), x]));
    v.itemAt = new Map((live ? lk.items || [] : []).map((i) => [i.id, i]));
    v.groupAt = new Map((live ? lk.partyGroups || [] : []).map((g) => [g.id, g]));
    v.bookAt = new Map((live ? lk.books || [] : []).map((b) => [b.id, b]));
    this._lkx = { lk, live, bookId, v }; return v;
  }
  L() { return this.lkx(!!this.api() && !!this.state.lk, this.state.lk || {}); }

  /* ---------------------------------------------------------------- header / rows */
  setF(patch) { this.setState({ f: { ...this.state.f, ...patch }, dirty: true, note: this.state.err ? '' : this.state.note, err: false }); }
  setRow(i, patch) { const rows = this.state.rows.slice(); rows[i] = { ...rows[i], ...patch }; this.setState({ rows, dirty: true, note: this.state.err ? '' : this.state.note, err: false }); }
  focusId(id) { setTimeout(() => { const el = document.getElementById(id); if (el) { el.focus(); if (el.select) try { el.select(); } catch (e) {} } }, 40); }
  interState() {
    const L = this.L(); const p = L.at.get(String(this.state.f.partyId)); const cs = (this.state.lk || {}).companyStateCode;
    if (this.state.doc && this.state.doc.placeOfSupply && cs) return this.state.doc.placeOfSupply !== cs;
    return !!(p && cs && p.stateCode && p.stateCode !== '00' && p.stateCode !== cs);
  }
  /** the book works insurance in Rs a unit (old OTHERSETTING InsuranceCalOnUnitBase — YARN PURCHASE A/C NEW) */
  insUnit(bookId) {
    const b = (((this.state && this.state.lk) || {}).books || []).find((x) => String(x.id) === String(bookId ?? (this.state ? this.state.f.bookId : '')));
    return !!(b && (b.settings || []).includes('InsuranceCalOnUnitBase'));
  }
  /** a saved line's freight (f) / insurance (i): kept as the rate (Rs a unit, or a % — base is the weight or amount ÷ 100)
   *  unless the amount saved does not come from it — then as the amount typed */
  byOf(w, base, per, amt) {
    const q = Number(base) || 0, a = Number(amt) || 0;
    // the rate to 4 places (the old grid kept amount ÷ weight unrounded: 1.80000080434831)
    const p = Math.round((Number(per) || 0) * 10000) / 10000;
    const s = (v) => (v ? String(v) : '');
    const by = a && Math.abs(r2(q * p) - a) > 0.005 ? 'amt' : 'per';
    return w === 'f' ? { freightPct: s(p), freightAmt: s(a), fBy: by } : { insurancePct: s(p), insAmt: s(a), iBy: by };
  }
  /** one row, worked out as the old grid (and the server): Basic → Dis → Freight → Insurance → Taxable → GST.
   *  Freight(%) is Rs a unit (amount = weight × per), or the amount typed (per = amount ÷ weight); insurance the same when
   *  the book works it a unit, else a % of the amount after discount */
  calc(r, inter, insUnit) {
    const n = (v) => Number(String(v ?? '').replace(/,/g, '')) || 0;
    const qty = n(r.qty), rate = n(r.rate);
    const basic = r2(qty * rate);
    const disc = r2(basic * n(r.discPct) / 100); const after = basic - disc;
    const freight = r.fBy === 'amt' ? r2(n(r.freightAmt)) : r2(qty * n(r.freightPct));
    const ins = r.iBy === 'amt' ? r2(n(r.insAmt)) : insUnit ? r2(qty * n(r.insurancePct)) : r2(after * n(r.insurancePct) / 100);
    const taxable = r2(after + freight + ins); const g = this.rcm() ? 0 : n(r.gstRate);
    const igst = inter ? r2(taxable * g / 100) : 0; const cgst = inter ? 0 : r2(taxable * g / 200);
    const fPer = r.fBy === 'amt' ? (qty ? Math.round(freight / qty * 10000) / 10000 : 0) : n(r.freightPct);
    const iPer = r.iBy === 'amt' ? (insUnit ? (qty ? Math.round(ins / qty * 10000) / 10000 : 0) : (after ? Math.round(ins / after * 1000000) / 10000 : 0)) : n(r.insurancePct);
    return { basic, disc, freight, ins, taxable, igst, cgst, sgst: cgst, amount: r2(taxable + igst + 2 * cgst), g, fPer, iPer };
  }

  /* ---------------------------------------------------------------- the pending lists */
  async openPick() {
    const api = this.api(); if (!api) return;
    if (this.state.doc && this.isView()) { this.fail('Open a new bill to pick from the pending list'); return; }
    const f = this.state.f;
    if (!f.bookId) { this.fail('Please Select Book'); return; }
    if (!this.iso(f.date)) { this.fail('Please Enter Proper Date'); return; }
    const pur = this.isPur(); const ret = this.isRet(); const gen = this.isGen();
    if ((pur || ret) && !f.partyId) { this.fail('Please Select Proper Details'); this.focusId('b-pt'); return; }
    if (this.isGS()) return;
    if (gen) { this.openTransLines(); return; }
    if (this.isPRet()) { this.openPurRtnLines(); return; }
    this.setState({ pl: { mode: pur ? 'purchase' : ret ? 'salertn' : 'sale', rows: [], q: '', cur: 0, tick: {}, msg: 'Loading…' } });
    this.focusId('pl-q');
    try {
      const path = pur ? '/vouchers/purchase-orders/pending-lines' : ret ? '/vouchers/sale-bills/pending-lines' : '/vouchers/dispatch-schedules/pending-lines';
      const params = { for: this.k().slug };
      if (!pur && f.partyId) params.partyId = f.partyId;
      let rows = await api.get(path, params);
      const used = new Set(this.state.rows.map((r) => r.sourceLineId).filter(Boolean));
      rows = (rows || []).filter((r) => !used.has(r.lineId));
      const dt = this.iso(f.date);
      if (!pur) rows = rows.filter((r) => !dt || String(r.date).slice(0, 10) <= dt);
      if (pur) {
        // the bill's party first (old list shows every pending order; the party's group on top)
        const p = this.L().at.get(String(f.partyId));
        const rank = (r) => (String(r.partyId) === String(f.partyId) ? 0 : p && p.partyGroupName && r.partyGroup === p.partyGroupName ? 1 : 2);
        rows = rows.slice().sort((a, b) => rank(a) - rank(b) || String(a.date).localeCompare(String(b.date)) || a.lineId - b.lineId);
      }
      if (this.state.pl && this.state.pl.mode !== 'items') this.setState({ pl: { ...this.state.pl, rows, msg: rows.length ? '' : pur ? 'No pending purchase order' : ret ? 'No sale bill of this party' : 'No pending challan' + (f.partyId ? ' for this party' : '') } });
    } catch (e) { if (this.state.pl) this.setState({ pl: { ...this.state.pl, msg: api.message(e) } }); }
  }
  openItems(i) {
    const L = this.L();
    this.setState({ pl: { mode: 'items', row: i, rows: L.items, q: String((this.state.rows[i] || {}).itemName || ''), cur: 0, tick: {}, msg: L.items.length ? '' : 'No items' } });
    this.focusId('pl-q');
  }
  plRows() {
    const pl = this.state.pl; if (!pl) return [];
    const q = String(pl.q || '').trim().toLowerCase(); if (!q) return pl.rows;
    if (this._plq && this._plq.q === q && this._plq.src === pl.rows) return this._plq.out;
    const words = q.split(/\s+/);
    const out = pl.rows.filter((r) => { const t = Object.values(r).filter((v) => v !== null && typeof v !== 'object').join(' ').toLowerCase(); return words.every((w) => t.includes(w)); });
    this._plq = { q, src: pl.rows, out }; return out;
  }
  plKey(e) {
    const pl = this.state.pl; if (!pl) return;
    const list = this.plRows(); const n = list.length;
    const mv = { ArrowDown: 1, ArrowUp: -1, PageDown: 12, PageUp: -12 }[e.key];
    if (mv) { e.preventDefault(); const cur = Math.max(0, Math.min(n - 1, (pl.cur || 0) + mv)); this.setState({ pl: { ...pl, cur } }); setTimeout(() => { const el = document.querySelector('.lt tbody tr.cur'); if (el) el.scrollIntoView({ block: 'nearest' }); }, 0); return; }
    if (e.key === ' ' && pl.mode !== 'items' && e.ctrlKey) { e.preventDefault(); this.toggleTick(list[pl.cur || 0]); return; }
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); this.plOk(); }
  }
  toggleTick(r) { if (!r) return; const pl = this.state.pl; const tick = { ...pl.tick }; if (tick[r.lineId]) delete tick[r.lineId]; else tick[r.lineId] = true; this.setState({ pl: { ...pl, tick } }); }
  plOk() {
    const pl = this.state.pl; if (!pl) return;
    const list = this.plRows();
    if (pl.mode === 'items') { const it = list[pl.cur || 0]; if (it) this.pickItem(pl.row, it); return; }
    const ticked = pl.rows.filter((r) => pl.tick[r.lineId]);
    const pick = ticked.length ? ticked : list[pl.cur || 0] ? [list[pl.cur || 0]] : [];
    if (pick.length) this.pickLines(pick);
  }
  /** pending lines picked: rows for the bill and the header from the first one (old FillDataFromChallanNo) */
  pickLines(list) {
    if (this.isRet()) { this.pickBillLines(list); return; }
    if (this.isGen()) { this.pickTransLines(list); return; }
    if (this.isPRet()) { this.pickPurRtnLines(list); return; }
    const pur = this.isPur(); const L = this.L(); const s = (v) => (v === null || v === undefined ? '' : String(v));
    const f = { ...this.state.f }; const first = list[0];
    if (!pur) {
      const other = list.find((r) => String(r.partyId) !== String(first.partyId));
      if (other) { this.fail('Please Select Challan Of Same Party'); return; }
      if (f.partyId && String(f.partyId) !== String(first.partyId) && this.state.rows.length) { this.fail('Please Select Challan Of Same Party'); return; }
    }
    const fresh = !this.state.rows.some((r) => r.itemId);
    const partyChanged = !pur && String(f.partyId || '') !== String(first.partyId || '');
    if (!pur) f.partyId = s(first.partyId);
    // the party set by the challan brings its own details, as choosing it in Party Name (old GetPartyDetails): its
    // collection person always; credit days, agent and sales person when the challan has none
    if (partyChanged) {
      const pp = L.at.get(String(first.partyId)) || {};
      const s0 = (v) => (v === null || v === undefined || v === 0 ? '' : String(v));
      f.collectionPersonId = s0(pp.collectionPersonId);
      if (!first.brokerId) f.brokerId = s0(pp.brokerId);
      if (!first.salesPersonId) f.salesPersonId = s0(pp.salesPersonId);
      if (first.creditDays === null || first.creditDays === undefined) f.creditDays = s0(pp.creditDays);
    }
    if (fresh || !f.deliveryPartyId) f.deliveryPartyId = s(first.deliveryPartyId || first.partyId);
    if (first.brokerId && (fresh || !f.brokerId)) f.brokerId = s(first.brokerId);
    if (first.salesPersonId && (fresh || !f.salesPersonId)) f.salesPersonId = s(first.salesPersonId);
    if (first.creditDays !== null && first.creditDays !== undefined && (fresh || f.creditDays === '')) f.creditDays = s(first.creditDays);
    if (!pur) {
      if (first.millId) f.millId = s(first.millId);
      if (first.transporterId) f.transporterId = s(first.transporterId);
      if (first.vehicleNo) f.vehicleNo = s(first.vehicleNo);
      if (first.vLrNo) f.lrNo = s(first.vLrNo);
      if (first.lrDate) f.lrDate = this.dmy(first.lrDate);
      // the order the schedule was made from: Order No / Order Dt (old Sal_SuppPONo / Sal_SuppPODate)
      if (first.refNo && (fresh || !f.orderNo)) { f.orderNo = s(first.refNo); f.orderDate = this.dmy(first.refDate); }
      const p = L.at.get(String(first.partyId)); if (p && p.tcsApplicable) f.isTcs = '1';
    }
    const made = list.map((r) => {
      const it = L.itemAt.get(r.itemId) || {};
      let rate = Number(r.rate) || 0;
      // a schedule line carries no GST of its own: the item's, and its rate (GST included) less GST — the bill the schedule makes
      const g = pur ? Number(r.gstRate) || 0 : Number(it.gstRate ?? r.gstRate) || 0;
      if (!pur && g) rate = Math.round(rate * 100 / (100 + g) * 1000) / 1000;
      return { ...this.blankRow(), itemId: r.itemId, itemCode: s(r.itemCode || it.code), itemName: s(r.itemName), brand: s(r.brand), grade: s(r.grade), hsn: s(r.hsn || it.hsn), unit: s(r.unit || it.unit),
        lotNo: s(r.lotNo), remark1: pur ? '' : s(r.remark1), pcs: pur ? '' : (Number(r.pcs) ? s(r.pcs) : ''), cops: pur ? '' : (Number(r.cops) ? s(r.cops) : ''), qty: s(r3(r.pendingQty)), rate: s(rate),
        discPct: Number(r.discPct) ? s(r.discPct) : '', freightPct: Number(r.freightPct) ? s(r.freightPct) : '', fBy: 'per', gstRate: s(g), sourceLineId: r.lineId,
        orderNo: pur ? s(r.number) : s(r.orderNumber), orderRate: pur ? s(r.rate) : '', challanNo: pur ? '' : s(r.number), challanDate: pur ? '' : this.dmy(r.date),
        purchaseRef: pur ? '' : s(r.purchaseRef), purchaseInvNo: pur ? '' : s(r.purchaseInvNo), lrNo: pur ? '' : s(r.lrNo), boxType: s(r.boxType), godownId: s(r.godownId) };
    });
    const rows = this.state.rows.filter((r) => r.itemId).concat(made);
    this.setState({ f, rows, pl: null, dirty: true, note: made.length + (made.length === 1 ? ' line' : ' lines') + ' added from the ' + this.k().pick, err: false });
    if (pur) this.focusId('b-dp'); else this.focusId('b-dt');
  }
  /** the general purchase book's type (old Bok_CarttonDetail): ImportTranPurInGenPur lists the transpoter's bills */
  importsTrans() { const b = this.L().bookAt.get(Number(this.state.f.bookId)); return !!(b && b.cartoonType === 'ImportTranPurInGenPur'); }
  /** old OpenChallanForm on a general purchase of an ImportTranPurInGenPur book: 'Pending Purchase Bill List For Selected
   *  Transpoter' — the year's purchase bills (to the bill date) carried by the party's transpoter, not charged yet */
  async openTransLines() {
    const api = this.api(); const f = this.state.f;
    if (!api || !f.partyId) return;
    if (!this.importsTrans()) { this.focusId('b-dp'); return; }
    this.setState({ pl: { mode: 'genpur', rows: [], q: '', cur: 0, tick: {}, msg: 'Loading…' } });
    try {
      const rows = await api.get('/general-purchases/transporter-lines', { partyId: f.partyId, to: this.iso(f.date) || undefined, exceptId: this.state.doc ? this.state.doc.id : undefined });
      const used = new Set(this.state.rows.map((r) => r.extra && r.extra.genPurLineId).filter(Boolean).map(String));
      const list = (rows || []).filter((r) => !used.has(String(r.lineId)));
      if (this.state.pl && this.state.pl.mode === 'genpur') this.setState({ pl: { ...this.state.pl, rows: list, msg: list.length ? '' : 'No pending purchase bill for this transpoter' } });
    } catch (e) { this.setState({ pl: null, note: api.message(e), err: true }); }
  }
  /** the purchase lines picked (old FillDataFromTranspoterLR / the ImportTranPurInGenPur fill): each as a line of the
   *  book's last item (old 'Please Select Item For Enrty' without one), Qty. = the purchase's weight, rate to type,
   *  its challan, lot, cops, grade, brand, L.R. and box; the line keeps the purchase line it charges */
  pickTransLines(list) {
    const L = this.L(); const s = (v) => (v === null || v === undefined ? '' : String(v)); const nz = (v) => (Number(v) ? String(v) : '');
    const it = this.genItemId ? L.itemAt.get(this.genItemId) : null;
    if (!it) { this.setState({ pl: null }); this.fail('Please Select Item For Enrty'); return; }
    const made = list.map((r) => ({ ...this.blankRow(), itemId: it.id, itemCode: s(it.code), itemName: s(it.name), hsn: s(it.hsn), unit: s(it.unit), gstRate: s(it.gstRate ?? ''),
      challanNo: s(r.challanNo), challanDate: this.dmy(r.challanDate), pcs: nz(r.pcs), cops: nz(r.cops), lotNo: s(r.lotNo), grade: s(r.grade), brand: s(r.brand), lrNo: s(r.lrNo),
      boxType: s(r.boxType), qty: s(r3(r.weight)), weight: s(r3(r.weight)), insurancePct: nz(r.insurancePct),
      extra: { genPurLineId: String(r.lineId), genPurNo: s(r.number) } }));
    const rows = this.state.rows.filter((r) => r.itemId).concat(made);
    this.setState({ rows, pl: null, dirty: true, note: made.length + (made.length === 1 ? ' line' : ' lines') + ' added from the Pending Purchase Bill List', err: false });
    this.focusId('b-dp');
  }
  /** general purchase, Enter on Party Name (old UpdatePartyDetailsOnEnter): the party's last debit account, the book's last
   *  item and the T.D.S. % of its last entry in the book */
  async genDefaults(partyId) {
    const api = this.api(); if (!api) return;
    try {
      const d = await api.get('/general-purchases/party-defaults', { partyId, bookId: this.state.f.bookId || undefined, type: this.isGS() ? 'sale' : undefined });
      this.genItemId = d.itemId || null;
      if (this.state.doc || String(this.state.f.partyId) !== String(partyId)) return;
      this.setF({ debitAccountId: d.accountId ? String(d.accountId) : '', tdsAccountId: d.tdsAccountId ? String(d.tdsAccountId) : '', tdsSection: d.tdsSection || '',
        ...(d.tdsRate !== null && d.tdsRate !== undefined ? { tdsRate: Number(d.tdsRate) } : {}) });
    } catch (e) {}
  }
  /** sale bill lines picked for a return (old FillDataFromChallanNo, Ftype 'SALRTN'): the bill's credit days (else the
   *  party's), agent and sales person (else the party's), delivery party; transpoter / vehicle from the purchase with the
   *  book's TranspoterFillFromPur, else from the bill; each line as billed (its full weight, rate, discount, freight), the
   *  bill as its Challan No / Date, and its Cartoon locked; the return date stays */
  pickBillLines(list) {
    const L = this.L(); const s = (v) => (v === null || v === undefined ? '' : String(v)); const s0 = (v) => (v === null || v === undefined || v === 0 ? '' : String(v));
    const f = { ...this.state.f }; const first = list[0];
    const pp = L.at.get(String(first.partyId)) || {};
    f.partyId = s(first.partyId);
    f.creditDays = Number(first.creditDays) ? s(first.creditDays) : s(pp.creditDays ?? 0);
    f.brokerId = first.brokerId ? s(first.brokerId) : s0(pp.brokerId);
    f.salesPersonId = first.salesPersonId ? s(first.salesPersonId) : s0(pp.salesPersonId);
    f.deliveryPartyId = s(first.deliveryPartyId || first.partyId);
    const book = L.bookAt.get(Number(f.bookId));
    const fromPur = !!(book && (book.settings || []).includes('TranspoterFillFromPur'));
    const tr = fromPur ? first.purchase || {} : { transporterId: first.transporterId, vehicleNo: first.vehicleNo };
    if (tr.transporterId) f.transporterId = s(tr.transporterId);
    if (tr.vehicleNo) f.vehicleNo = s(tr.vehicleNo);
    if (pp.tcsApplicable) f.isTcs = '1';
    const made = list.map((r) => {
      const it = L.itemAt.get(r.itemId) || {};
      return { ...this.blankRow(), itemId: r.itemId, itemCode: s(r.itemCode || it.code), itemName: s(r.itemName), brand: s(r.brand), grade: s(r.grade), hsn: s(r.hsn || it.hsn), unit: s(r.unit || it.unit),
        lotNo: s(r.lotNo), pcs: Number(r.pcs) ? s(r.pcs) : '', cops: Number(r.cops) ? s(r.cops) : '', qty: s(r3(r.qty)), rate: s(r.rate), discPct: Number(r.discPct) ? s(r.discPct) : '',
        ...this.byOf('f', r.qty, r.freightPct, r.freightAmount), gstRate: s(r.gstRate), sourceLineId: r.lineId, challanNo: s(r.number), challanDate: this.dmy(r.date),
        purchaseRef: s(r.purchaseRef), purchaseInvNo: s(r.purchaseInvNo), lrNo: s(r.lrNo), boxType: s(r.boxType) };
    });
    const rows = this.state.rows.filter((r) => r.itemId).concat(made);
    this.setState({ f, rows, pl: null, dirty: true, note: made.length + (made.length === 1 ? ' line' : ' lines') + ' added from the Sales Bill List', err: false });
    this.focusId('b-dt');
  }
  /** old OpenChallanForm of a purchase return (FrmItemSelection PURRTN, 'Pending GRN Challan List'): the party's purchase
   *  bill lines of the year that no return has taken */
  async openPurRtnLines() {
    const api = this.api(); const f = this.state.f;
    if (!api || !f.partyId) return;
    this.setState({ pl: { mode: 'purrtn', rows: [], q: '', cur: 0, tick: {}, msg: 'Loading…' } });
    this.focusId('pl-q');
    try {
      const rows = await api.get('/purchase-returns/bill-lines', { partyId: f.partyId, exceptId: this.state.doc ? this.state.doc.id : undefined });
      const used = new Set(this.state.rows.map((r) => r.sourceLineId).filter(Boolean).map(String));
      const list = (rows || []).filter((r) => !used.has(String(r.lineId)));
      if (this.state.pl && this.state.pl.mode === 'purrtn') this.setState({ pl: { ...this.state.pl, rows: list, msg: list.length ? '' : 'No purchase bill of this party to return' } });
    } catch (e) { this.setState({ pl: null, note: api.message(e), err: true }); }
  }
  /** purchase lines picked for a return (old FillDataFromChallanNo, Ftype 'PURRTN'): the party and delivery party, Inv No
   *  and D.O. No = the purchase's invoice, its credit days, agent and vehicle; each line as bought — item, brand, grade,
   *  remark, the purchase line's challan dated as the purchase, lot, cartoon, cops, its full weight, rate, discount and
   *  GST — with no freight and no L.R. (the old query's 0 / ''); the return and invoice dates stay */
  pickPurRtnLines(list) {
    const L = this.L(); const s = (v) => (v === null || v === undefined ? '' : String(v)); const s0 = (v) => (v === null || v === undefined || v === 0 ? '' : String(v));
    const f = { ...this.state.f }; const first = list[0];
    const pp = L.at.get(String(first.partyId)) || {};
    f.partyId = s(first.partyId); f.deliveryPartyId = s(first.partyId);
    if (String(first.invNo || '').trim()) { f.invNo = s(first.invNo); f.doNo = s(first.invNo); }
    f.creditDays = first.creditDays !== null && first.creditDays !== undefined ? s(first.creditDays) : s(pp.creditDays ?? '');
    f.brokerId = first.brokerId ? s(first.brokerId) : s0(pp.brokerId);
    if (first.vehicleNo) f.vehicleNo = s(first.vehicleNo);
    const made = list.map((r) => {
      const it = L.itemAt.get(r.itemId) || {};
      return { ...this.blankRow(), itemId: r.itemId, itemCode: s(r.itemCode || it.code), itemName: s(r.itemName), brand: s(r.brand), grade: s(r.grade), hsn: s(r.hsn || it.hsn), unit: s(r.unit || it.unit),
        remark1: s(r.remark1), challanNo: s(r.challanNo), challanDate: this.dmy(r.date), lotNo: s(r.lotNo), pcs: Number(r.pcs) ? s(r.pcs) : '', cops: Number(r.cops) ? s(r.cops) : '',
        qty: s(r3(r.qty)), rate: s(r.rate), discPct: Number(r.discPct) ? s(r.discPct) : '', fBy: 'per', gstRate: s(r.gstRate), godownId: s(r.godownId), sourceLineId: r.lineId };
    });
    const rows = this.state.rows.filter((r) => r.itemId).concat(made);
    this.setState({ f, rows, pl: null, dirty: true, note: made.length + (made.length === 1 ? ' line' : ' lines') + ' added from the ' + this.k().pick, err: false });
    this.focusId('b-dp');
  }
  pickItem(i, it) {
    const s = (v) => (v === null || v === undefined ? '' : String(v));
    const rows = this.state.rows.slice(); const r = rows[i] || this.blankRow();
    rows[i] = { ...r, itemId: it.id, itemCode: s(it.code), itemName: s(it.name), hsn: s(it.hsn), unit: s(it.unit), gstRate: s(it.gstRate ?? 5) };
    this.setState({ rows, pl: null, dirty: true });
    this.focusId('b-' + r.key + '-brand');
  }
  addRow(copyFrom) {
    const rows = this.state.rows.slice();
    const p = copyFrom != null ? rows[copyFrom] : null;
    // the next carton of the same order: item, brand, grade, lot, rate, GST and the order are carried down
    const pc = p ? this.calc(p, false, this.insUnit()) : null;
    const nr = p ? { ...this.blankRow(), itemId: p.itemId, itemCode: p.itemCode, itemName: p.itemName, brand: p.brand, grade: p.grade, hsn: p.hsn, unit: p.unit, lotNo: p.lotNo, rate: p.rate,
      discPct: p.discPct, freightPct: pc.fPer ? String(pc.fPer) : '', insurancePct: pc.iPer ? String(pc.iPer) : '', gstRate: p.gstRate, boxType: p.boxType, sourceLineId: p.sourceLineId, orderNo: p.orderNo, orderRate: p.orderRate,
      challanDate: p.challanDate, lrNo: p.lrNo } : this.blankRow();
    rows.push(nr); this.setState({ rows, dirty: true });
    // old: after a new row the grid's Item Name (SetFocusedColumnAfterFormOpen('I_Name'))
    this.focusId('b-' + nr.key + '-itemName');
  }
  delRow(i) { const rows = this.state.rows.slice(); rows.splice(i, 1); this.setState({ rows, dirty: true }); }

  /* ---------------------------------------------------------------- keys */
  globalKey(e) {
    if (this.srKey(e)) return;
    if (this.state.ud) return; // the Upload Document window handles its own keys
    if (this.state.pl) { if (e.key === 'Escape') { e.preventDefault(); this.setState({ pl: null }); } return; }
    // old FrmPlySaleBill / FrmPlyPurchaseBill FrmMain_KeyDown: F2 / Ctrl+S / Alt+S save, Alt+D delete, Alt+C cancel,
    // Ctrl+L the party's ledger
    if (oldEntryKeys(e, { save: () => this.save(), remove: () => this.remove(), cancel: () => this.cancel(), ledgerOf: () => this.state.f.partyId, go: (h) => this.go(h), sfx: this.sfx() })) return;
    // old F11: the stock ledger of the item in focus (OpenItemLedgerFromSalePurchase 'STOCKLEDGER')
    if (e.key === 'F11') { const r = this.state.rows[this.rowAt()]; if (r && r.itemName) { e.preventDefault(); try { window.localStorage.setItem('yf-reg', JSON.stringify({ key: 'stkled', q: r.itemName, show: true })); } catch (x) {} this.go('Registers' + this.sfx() + '.dc.html'); } return; }
    if (e.key === 'F3') { e.preventDefault(); if (!this.isRet() && !this.isPRet()) this.openPick(); return; }
    if (e.key === 'Escape') {
      if (document.querySelector('.lkp, .dfp')) return; // an open dropdown / calendar closes first
      e.preventDefault();
      // old FrmMain_KeyDown: the second Esc closes the form (EscCount); the first only closes an open list
      this.escN = (this.escN || 0) + 1;
      if (this.escN >= 2) { this.escN = 0; this.go(this.backHref()); }
    }
  }
  backHref() { const b = this.state.back; return b ? b.href : this.k().reg + this.sfx() + '.dc.html'; }
  /** the grid row the cursor is in (its cells are b-<row key>-<column>); none: the last row with an item */
  rowAt() {
    const id = (document.activeElement && document.activeElement.id) || '';
    const rows = this.state.rows;
    const at = rows.findIndex((r) => id.startsWith('b-' + r.key + '-'));
    if (at >= 0) return at;
    for (let i = rows.length - 1; i >= 0; i--) if (rows[i].itemName) return i;
    return -1;
  }
  cellKey(e, i, key, last) {
    if (e.key === 'Delete' && e.ctrlKey) { e.preventDefault(); this.delRow(i); return; }
    if (key === 'itemName' && (e.key === 'Enter' || e.key === 'F4')) {
      const r = this.state.rows[i];
      if (!r.itemId || e.key === 'F4') { e.preventDefault(); e.stopPropagation(); this.openItems(i); }
      return;
    }
    if (e.key === 'Enter' && last && i === this.state.rows.length - 1) {
      e.preventDefault(); e.stopPropagation();
      if (window.confirm('Do You Want To Add New Row?')) this.addRow(i);
      else this.focusId(this.isGen() ? 'b-rm' : 'b-tr'); // old: VGridControl1.FocusFirst — Other Details; a general purchase: Remark (TxtRmk)
    }
  }

  /* ---------------------------------------------------------------- party's (group's) outstanding */
  creditKey() {
    const f = this.state.f; if (!f.partyId || !this.state.lk) return '';
    const p = this.L().at.get(String(f.partyId));
    return p && p.partyGroupId ? 'g' + p.partyGroupId : 'p' + f.partyId;
  }
  async loadCredit() {
    const key = this.creditKey(); const api = this.api();
    if (!api || key === this._ck) return;
    this._ck = key;
    if (!key) { this.setState({ cs: null }); return; }
    this.setState({ cs: { key, loading: true } });
    try {
      const d = key[0] === 'g' ? await api.get('/party-groups/' + key.slice(1) + '/summary', { side: this.k().side }) : await api.get('/accounts/' + key.slice(1) + '/summary');
      if (this._ck === key) this.setState({ cs: { key, d } });
    } catch (e) { if (this._ck === key) this.setState({ cs: { key, err: api.message(e) } }); }
  }
  /** old TxtBillNo_KeyDown: a number already saved opens that bill; on a new sale bill the Pending Challan List opens */
  async billNoEnter() {
    const api = this.api(); const f = this.state.f; const doc = this.state.doc;
    const typed = String(f.number || '').trim(); const auto = doc ? doc.number : this.state.nextNo;
    if (api && typed && typed !== auto) {
      try {
        const r = await api.get('/vouchers/' + this.k().slug + '/by-number', { number: typed });
        if (r && r.doc) { this.openOther(r.doc); return; }
      } catch (e) {}
    }
    if (!doc && !this.isPur() && !this.isRet()) { this.openPick(); return; }
    // old PURRTN TxtBillNo_KeyDown: the bill no is the return's Inv No too
    if ((this.isPRet() || this.isGS() || this.isGRet()) && !doc && (typed || auto)) this.setF({ invNo: typed || auto });
    this.focusId('b-dt');
  }
  openOther(b) {
    try { window.localStorage.setItem(this.k().openKey, JSON.stringify({ t: Date.now(), id: b.id, no: b.number })); } catch (e) {}
    if (this.isView()) { this._raw = null; this._rd && this._rd(); } else this.go(this.k().page + this.sfx() + '.dc.html');
  }
  /** old CheckPtyInvNo: a supplier invoice already billed opens that bill */
  async checkInv() {
    const api = this.api(); const f = this.state.f;
    if (!api || !this.isPur() || this.isPRet() || this.isGS() || !f.partyId || !String(f.invNo || '').trim()) return;
    const doc = this.state.doc;
    if (doc && String(doc.refNo || '').trim().toUpperCase() === String(f.invNo).trim().toUpperCase()) return;
    try {
      const r = await api.get('/purchase-bills/by-invoice', { partyId: f.partyId, invNo: f.invNo, exceptId: doc ? doc.id : undefined });
      if (r && r.bill) {
        if (window.confirm('Party Invoice No Already Exists (' + r.bill.number + '). Do you want to open it?')) this.openOther(r.bill);
        else { this.fail('Party Invoice No Already Exists'); this.focusId('b-inv'); }
      }
    } catch (e) {}
  }

  /* ---------------------------------------------------------------- save */
  fail(msg) { this.setState({ note: msg, err: true }); return null; }
  tdsRateNow() {
    if (!this.isPur() || this.isGS()) return 0;
    const f = this.state.f; if (f.tdsRate !== null && f.tdsRate !== undefined) return Number(f.tdsRate) || 0;
    const L = this.L(); const p = L.at.get(String(f.partyId)); const b = L.bookAt.get(Number(f.bookId));
    return p && p.tdsApplicable ? Number(p.tdsRate) || (b ? Number(b.tdsRate) || 0 : 0) : 0;
  }
  /** an old validation rule (ValidationMst) / form setting (FormSettingMst) that is on for this form (SAL / PUR) */
  ft() { return this.isGRet() ? (this.isGS() ? 'GENSALRTN' : 'GENPURRTN') : null; }
  rule(n) { const lk = this.state.lk; const r = lk && lk.rules ? lk.rules[this.ft() || (this.isGS() ? 'GENSAL' : this.isGen() ? 'GENPUR' : this.isPRet() ? 'PURRTN' : this.isPur() ? 'PUR' : this.isRet() ? 'SALRTN' : 'SAL')] : null; return !!(r && r.includes(n)); }
  formSet(n) { const lk = this.state.lk; const r = lk && lk.formSettings ? lk.formSettings[this.ft() || (this.isGS() ? 'GENSAL' : this.isGen() ? 'GENPUR' : this.isPRet() ? 'PURRTN' : this.isPur() ? 'PUR' : this.isRet() ? 'SALRTN' : 'SAL')] : null; return !!(r && r.includes(n)); }
  /** "Please Enter Date Between …" when a date is outside the year, else '' */
  outOfYear(iso, what) {
    const api = this.api(); const fy = api && api.fy ? api.fy : null;
    if (!iso || !fy || !fy.startDate || !fy.endDate || (iso >= fy.startDate.slice(0, 10) && iso <= fy.endDate.slice(0, 10))) return '';
    const d = (x) => x.slice(0, 10).split('-').reverse().join('-');
    return 'Please Enter ' + (what || '') + 'Date Between ' + d(fy.startDate) + ' TO ' + d(fy.endDate);
  }
  /** the checks of the old Save (BtnSave_Click), in its order and with its messages */
  body() {
    const f = this.state.f; const pur = this.isPur(); const L = this.L(); const api = this.api();
    const n = (v) => (v === '' || v === null || v === undefined ? null : Number(String(v).replace(/,/g, '')));
    const id = (v) => (v ? Number(v) : null);
    const admin = !!(api && api.user && api.user.role === 'ADMIN');
    const insUnit = this.insUnit();
    if (!f.bookId) return this.fail('Please select Book');
    const date = this.iso(f.date);
    if (!date) return this.fail('Please Enter Proper Bill Date');
    const oy = this.outOfYear(date); if (oy) return this.fail(oy);
    if (!admin && date > this.iso(this.today())) return this.fail('Future Date Entry Not Allow');
    if (!f.partyId) return this.fail('Please Select Party');
    const party = L.at.get(String(f.partyId));
    if (party && party.status === 'BLOCKED') return this.fail(pur ? 'You Can Not Create Bill For Block Party' : 'You Can Not Create Bill / Challan For Block Party');
    if (pur) {
      if (!String(f.invNo || '').trim()) return this.fail('Please Enter Inv No');
      const inv = this.iso(f.invDate);
      if (!inv) return this.fail('Please Enter Proper Party Invoice Date');
      const oi = this.outOfYear(inv, 'Inv '); if (oi) return this.fail(oi);
      if (inv > date) return this.fail('Invoice Date Gater Then Bill Date');
    } else if (this.formSet(16) && party && !String(party.gstin || '').trim()) return this.fail('Please Add GST No. For Selected Party : ' + party.name);
    if (f.isTcs === '1') {
      if (!pur && party && !party.tcsApplicable) return this.fail('Invalid Tcs Party, Please First Tick In Party Master For Tcs Apply');
      if (pur && this.tdsRateNow() > 0) return this.fail('TCS Can Not Be Apply While You Apply TDS In Bill.');
    }
    // general purchase (old BtnSave 'GENPUR'): the debit account, not the party itself
    if (this.isGen()) {
      if (!f.debitAccountId) return this.fail('Please select debit account');
      if (String(f.debitAccountId) === String(f.partyId)) return this.fail('Debit Account And Party Name Should Not Be Same, Please Select Diff Debit Account');
    }
    const rows = this.state.rows.filter((r) => r.itemId || r.qty || r.rate);
    if (!rows.length) return this.fail('Please Select Item');
    const what = pur ? 'Purchase' : 'Sale';
    for (const [i, r] of rows.entries()) {
      const at = 'Row ' + (i + 1) + ': ';
      if (!r.itemId) return this.fail(at + 'Please Select Item');
      if (!(n(r.qty) > 0)) return this.fail(at + 'Please Check Book Setting Or Enter Qty');
      if (!(n(r.rate) > 0)) return this.fail(at + 'Rate Is Zero Please Enter Proper Rate.');
      // brand / grade: a purchase (old 'PUR' / 'PURRTN'), not a general purchase
      if (!this.isGen() && !String(r.brand || '').trim()) return this.fail(at + 'Invalid Brand In This ' + what + '., Please Enter Brand.');
      if (!this.isGen() && !String(r.grade || '').trim()) return this.fail(at + 'Invalid Grade In This ' + what + '., Please Enter Grade.');
      if (r.challanDate && !this.iso(r.challanDate)) return this.fail(at + 'Invalid Challan Date, Please Enter Challan Date.');
      // rule 77: In Tradding In Gen Sal & Purchase Challan Date Req Compulsory
      if (pur && this.rule(77) && !this.iso(r.challanDate)) return this.fail(at + 'Invalid Challan Date, Please Enter Challan Date.');
    }
    const net = this.netNow(rows, insUnit);
    if (net < 0) return this.fail('Net Amount Should Not Be Negative.');
    if (!net && !admin) return this.fail(pur ? 'NetAmount Can Not  be Zero' : 'Please Amount Can Not be Zero');
    const auto = this.state.doc ? this.state.doc.number : this.state.nextNo;
    const due = this.dueIso();
    return {
      bookId: id(f.bookId), number: f.number && f.number !== auto ? f.number.trim() : undefined, date: this.iso(f.date),
      partyId: id(f.partyId), deliveryPartyId: id(f.deliveryPartyId), brokerId: id(f.brokerId), salesPersonId: id(f.salesPersonId),
      creditDays: n(f.creditDays) ?? 0, dueDate: due, millId: pur ? undefined : id(f.millId), doNo: pur ? f.doNo || null : undefined,
      // sale: Order No / Order Dt (old Sal_SuppPONo / Sal_SuppPODate); purchase: the supplier's invoice
      refNo: pur ? f.invNo.trim() : f.orderNo.trim() || null, refDate: pur ? this.iso(f.invDate) || this.iso(f.date) : this.iso(f.orderDate),
      transporterId: id(f.transporterId), lrNo: f.lrNo || null, lrDate: this.iso(f.lrDate), vehicleNo: f.vehicleNo || null, driverName: f.driverName || null, ewbNo: f.ewbNo || null,
      collectionPersonId: id(f.collectionPersonId), isTcs: f.isTcs === '1', addLess: n(f.addLess) || 0, remark: f.remark || null,
      tdsRate: pur ? this.tdsRateNow() : undefined,
      reverseCharge: this.isGen() ? this.rcm() : undefined,
      parcels: pur && !this.isPRet() ? undefined : n(f.parcels) ?? null, currency: pur || !f.currency ? undefined : f.currency,
      extra: this.isGen() ? { gstTranType: this.rcm() ? 'RCM' : 'B2B', tdsAccountId: f.tdsAccountId || '', tdsSection: f.tdsSection || '' }
        : this.isPRet() ? { driverLicense: f.driverLicense.trim(), suppPoNo: f.suppPoNo.trim(), suppPoDate: this.iso(f.suppPoDate) ? f.suppPoDate : '', adjBillNo: f.adjBillNo.trim(), adjBillDate: this.iso(f.adjBillDate) ? f.adjBillDate : '' }
        : pur ? undefined : { qtyNoHsn: f.qtyNoHsn ? '1' : '', tranDocNo: f.tranDocNo.trim(), tranDocDate: this.iso(f.tranDocDate) ? f.tranDocDate : '', driverLicense: f.driverLicense.trim(),
        adjBillNo: f.adjBillNo.trim(), adjBillDate: this.iso(f.adjBillDate) ? f.adjBillDate : '', poNo: f.poNo.trim(), godownCompanyId: f.godownCompanyId || '', haste: f.haste.trim(),
        parcelNo: f.parcelNo.trim(), policyId: f.policyId || '' },
      lines: rows.map((r) => { const c = this.calc(r, false, insUnit); return { itemId: r.itemId, ...(this.isGen() ? { accountId: id(f.debitAccountId), weight: n(r.weight) ?? null } : {}), brand: r.brand || null, grade: r.grade || null, hsn: r.hsn || null, unit: r.unit || undefined, lotNo: r.lotNo || null,
        pcs: n(r.pcs) || 0, cops: n(r.cops) || 0, qty: n(r.qty), rate: n(r.rate), discPct: n(r.discPct) || 0,
        // Rs a unit and the amount it comes to (or the amount typed) — the server takes the amount as given
        freightPct: c.fPer || 0, freightAmount: c.freight || 0, insurancePct: c.iPer || 0, insuranceAmount: c.ins || 0,
        gstRate: this.rcm() ? 0 : n(r.gstRate) ?? undefined, remark1: r.remark1 || null, challanNo: r.challanNo || null, challanDate: this.iso(r.challanDate), lrNo: r.lrNo || null,
        purchaseRef: r.purchaseRef || null, purchaseInvNo: r.purchaseInvNo || null, sourceLineId: r.sourceLineId || undefined, godownId: id(r.godownId),
        extra: { ...(r.extra && typeof r.extra === 'object' ? Object.fromEntries(Object.entries(r.extra).filter(([, v]) => typeof v === 'string')) : {}), boxType: r.boxType || '', ...(pur ? { orderId: r.orderNo || '', orderRate: r.orderRate ? String(r.orderRate) : '' } : {}) } }; })
    };
  }
  /** the net amount the rows come to (as the totals below the grid) */
  netNow(rows, insUnit) {
    const f = this.state.f; const inter = this.interState(); const tcsOn = f.isTcs === '1';
    const party = this.L().at.get(String(f.partyId)); const tcsRate = tcsOn ? (this.isPur() && !this.isGS() ? 0.1 : this.partyTcsRate(party)) : 0;
    let t = 0;
    for (const r of rows) { const c = this.calc(r, inter, insUnit); t += c.amount + (tcsOn ? r2((c.taxable + c.igst + c.cgst + c.sgst) * tcsRate / 100) : 0); }
    return Math.round(r2(t + (Number(String(f.addLess || '').replace(/,/g, '')) || 0)));
  }
  /** the party's TCS rate as the server takes it (a party marked for TCS with no rate: 0.1 %; a rate of 0 stays 0) */
  partyTcsRate(party) { const v = party ? party.tcsRate : null; return v === null || v === undefined || v === '' ? 0.1 : Number(v) || 0; }
  dueIso() {
    const f = this.state.f; const d = this.iso(f.date); if (!d) return null;
    const t = new Date(d + 'T00:00:00'); t.setDate(t.getDate() + (Number(f.creditDays) || 0));
    const z = (x) => String(x).padStart(2, '0'); return t.getFullYear() + '-' + z(t.getMonth() + 1) + '-' + z(t.getDate());
  }
  async save() {
    const api = this.api(); if (!api || this.state.busy) return;
    const body = this.body(); if (!body) return;
    const doc = this.state.doc; const k = this.k();
    // old: a purchase bill of the same party, date, book and net amount already made → ask before making another
    if (this.isPur() && !doc) {
      try {
        const net = this.netNow(this.state.rows.filter((r) => r.itemId || r.qty || r.rate), this.insUnit());
        const r = await api.get('/vouchers/' + k.slug, { view: 'header', partyId: body.partyId, bookId: body.bookId, from: body.date, to: body.date, pageSize: 200, fields: 'number,refNo,netAmount,date,partyName' });
        const same = (r.data || []).filter((x) => Math.round(Number(x.netAmount) || 0) === net);
        if (same.length) {
          const lines = same.map((x) => 'Bill No: ' + x.number + ',Invoice No: ' + (x.refNo || '') + ',Party Name: ' + (x.partyName || '') + ',Bill Date: ' + this.dmy(x.date)).join('\r\n');
          if (!window.confirm(lines + '\r\n\r\nPurchase Bill Already Made For Selected Party In Selected Date, Do You Want To Make Other Bill?')) { this.setState({ note: 'Purchase Bill Already Made Validation', err: true }); return; }
        }
      } catch (e) {}
    }
    this.setState({ busy: true, note: 'Saving…', err: false });
    try {
      const d = doc ? await api.put('/vouchers/' + k.slug + '/' + doc.id, body) : await api.post('/vouchers/' + k.slug, body);
      api.invalidate();
      const tds = d.tdsAmount ? ' · TDS ₹ ' + Number(d.tdsAmount).toFixed(2) : '';
      // as the old form (CleareText → FocusedAfterSave): after a change too, a new bill starts in the same book
      if (doc) { this.setState({ busy: false }); this.fresh('✓ Bill Save Successfully With Bill No. :- ' + d.number + tds, d.bookId); return; }
      // as the old form (FocusedAfterSave): the next bill starts at once, in the same book
      const f = this.state.f;
      this.setState({ busy: false, note: '✓ Bill Save Successfully With Bill No. :- ' + d.number + tds, err: false, f: { ...this.blank(), bookId: f.bookId, date: f.date }, rows: [] });
      this.peekNumber(f.bookId);
      this.focusId(this.isPur() ? 'b-pt' : 'b-no');
    } catch (e) { this.setState({ busy: false, note: api.message(e), err: true }); }
  }
  async remove() {
    const api = this.api(); const doc = this.state.doc;
    if (!doc) { this.cancel(); return; }
    if (!api) return;
    if (!window.confirm('Are You Sure Want To Delete ' + this.k().title + ' ' + doc.number + '?')) return;
    this.setState({ busy: true });
    try { await api.del('/vouchers/' + this.k().slug + '/' + doc.id); api.invalidate(); this.setState({ busy: false }); this.fresh('✓ Bill Deleted Successfully With Bill No. :- ' + doc.number, doc.bookId); }
    catch (e) { this.setState({ busy: false, note: api.message(e), err: true }); }
  }
  /** a new bill in the same book (old CleareText), with a note; an open bill is left */
  fresh(note, bookId) {
    if (this.isView()) {
      try { if (note) window.localStorage.setItem('yf-flash', note); } catch (e) {}
      this.go(this.k().page + this.sfx() + '.dc.html');
      return;
    }
    const keep = String(bookId || this.state.f.bookId || '');
    this.setState({ doc: null, dirty: false, f: { ...this.blank(), bookId: keep }, rows: [], note: note || '', err: false });
    this.peekNumber(keep);
    this.focusId(this.isPur() ? 'b-pt' : 'b-no');
  }
  cancel() {
    // old BtnCancle: CleareText, then Book Name (FormSetting 89 off)
    const f = this.state.f; const doc = this.state.doc;
    if (doc && this.isView()) { this.fresh('', doc.bookId); return; }
    this.setState({ doc: null, dirty: false, f: { ...this.blank(), bookId: doc ? String(doc.bookId) : f.bookId }, rows: [], note: 'Cleared', err: false });
    if (doc) this.peekNumber(doc.bookId);
    this.focusId('b-bk');
  }
  async einvoice() {
    const api = this.api(); const doc = this.state.doc; if (!api || !doc) return;
    this.setState({ busy: true, note: 'Generating e-invoice…', err: false });
    try { await api.post('/eway-bills/' + doc.id + '/einvoice', {}); api.invalidate(); await this.openRec({ id: doc.id }); this.setState({ busy: false, note: '✓ E-invoice generated', err: false }); }
    catch (e) { this.setState({ busy: false, note: api.message(e), err: true }); }
  }

  renderVals() { const v = this.renderVals0(); const st = this.state || {}; v.bootCls = this.api() && !st.lk && !st.err ? 'booting' : ''; return v; }
  renderVals0() {
    const st = this.state; const theme = this.props.theme ?? 'dark'; const sfx = this.sfx(); const k = this.k(); const pur = this.isPur();
    const live = !!this.api() && !!st.lk; const lk = st.lk || {};
    const L = this.lkx(live, lk);
    const f = st.f; const doc = st.doc; const isRec = !!doc;
    const inr = (x, d) => { const v = Number(x) || 0; const s = Math.abs(v).toFixed(d); let [i, fr] = s.split('.'); let l3 = i.slice(-3), rest = i.slice(0, -3); if (rest) l3 = ',' + l3; rest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ','); return (v < 0 ? '-' : '') + rest + l3 + (fr ? '.' + fr : ''); };
    const party = L.at.get(String(f.partyId)); const dparty = L.at.get(String(f.deliveryPartyId));
    const addrOf = (a) => (a ? [a.name, [a.address1, a.area, a.city].filter(Boolean).join(', '), a.gstin ? 'GST ' + a.gstin : '', a.mobile ? 'Mo. ' + a.mobile : ''].filter(Boolean).join(' · ') : '—');

    // the grid
    const inter = this.interState(); const tcsOn = f.isTcs === '1'; const tcsRate = tcsOn ? (pur && !this.isGS() ? 0.1 : this.partyTcsRate(party)) : 0;
    const ret = this.isRet();
    const defs = COLS[this.kd()];
    const tot = { qty: 0, pcs: 0, cops: 0, basic: 0, disc: 0, freight: 0, ins: 0, taxable: 0, igst: 0, cgst: 0, sgst: 0, tcs: 0, amount: 0 };
    const bySlab = new Map();
    // as the old grid (EnterMoveNextColumn): Enter walks every column but Item Id, read-only ones too; the last column
    // of the last row asks for a new row
    const lastEd = defs.length - 1;
    const keep = !!doc && !st.dirty; const insUnit = this.insUnit();
    const grid = st.rows.map((r, i) => {
      const cNow = this.calc(r, inter, insUnit);
      const c = keep && r.saved ? r.saved : cNow;
      // freight / insurance: the side not typed shows what it works out to (Rs a unit ↔ amount)
      const shown = { freightPct: r.fBy === 'amt' ? (cNow.fPer ? String(cNow.fPer) : '') : r.freightPct, freightAmt: r.fBy === 'amt' ? r.freightAmt : cNow.freight ? cNow.freight.toFixed(2) : '',
        insurancePct: r.iBy === 'amt' ? (cNow.iPer ? String(cNow.iPer) : '') : r.insurancePct, insAmt: r.iBy === 'amt' ? r.insAmt : cNow.ins ? cNow.ins.toFixed(2) : '' };
      const byKey = { freightPct: { fBy: 'per' }, freightAmt: { fBy: 'amt' }, insurancePct: { iBy: 'per' }, insAmt: { iBy: 'amt' } };
      const tcs = keep && r.saved ? r.saved.tcs : tcsOn ? r2((c.taxable + c.igst + c.cgst + c.sgst) * tcsRate / 100) : 0;
      const num = (v) => Number(String(v ?? '').replace(/,/g, '')) || 0;
      tot.qty += num(r.qty); tot.pcs += num(r.pcs); tot.cops += num(r.cops);
      ['basic', 'disc', 'freight', 'ins', 'taxable', 'igst', 'cgst', 'sgst'].forEach((x) => { tot[x] += c[x]; }); tot.tcs += tcs; tot.amount += c.amount;
      const sk = c.g || 0; const sl = bySlab.get(sk) || { taxable: 0, igst: 0, cgst: 0, sgst: 0 }; sl.taxable += c.taxable; sl.igst += c.igst; sl.cgst += c.cgst; sl.sgst += c.sgst; bySlab.set(sk, sl);
      const v = { ...r, basic: inr(c.basic, 2), disc: inr(c.disc, 2), freight: inr(c.freight, 2), ins: inr(c.ins, 2), taxable: inr(c.taxable, 2),
        igstP: c.igst || (inter && !c.cgst) ? c.g : '', igst: c.igst || (inter && !c.cgst) ? inr(c.igst, 2) : '', cgstP: c.igst || (inter && !c.cgst) ? '' : c.g / 2, cgst: c.igst || (inter && !c.cgst) ? '' : inr(c.cgst, 2),
        sgstP: c.igst || (inter && !c.cgst) ? '' : c.g / 2, sgst: c.igst || (inter && !c.cgst) ? '' : inr(c.sgst, 2),
        tcsP: tcsOn ? tcsRate : '', tcs: tcsOn ? inr(tcs, 2) : '', amount: inr(c.amount + tcs, 2), orderRate: r.orderRate ? inr(r.orderRate, 2) : '' };
      const cells = defs.map((d, j) => {
        const [key, label, t, w] = d;
        // a return line from the Sales Bill List keeps its Cartoon (old DisableGridColumnONChallanSelection: SQ_FM)
        const ed = (t === 'e' || t === 'n' || t === 'd' || (t === 'item' && !r.sourceLineId)) && !(ret && key === 'pcs' && r.sourceLineId);
        // the line Godown (old Gdown, GodownMst): a list
        if (t === 'g') return { ed: false, ro: false, sel: true, id: 'b-' + r.key + '-' + key, l: label, v: r[key] ? String(r[key]) : '', w: 'width: ' + w + 'px',
          opts: [{ v: '', t: '' }].concat(L.lineGodowns.map((g) => ({ v: String(g.id), t: g.name }))), on: (e) => this.setRow(i, { [key]: e.target.value }), key: (e) => this.cellKey(e, i, key, j === lastEd) };
        if (!ed) {
          const stop = key !== 'itemCode';
          return { ed: false, ro: true, sel: false, v: v[key] === null || v[key] === undefined ? '' : String(v[key]), cls: (t === 'c' && key !== 'orderNo' ? 'c r' : 'c') + (key === 'itemName' || key === 'amount' ? ' st' : ''),
            id: stop ? 'b-' + r.key + '-' + key : undefined, ti: stop ? 0 : undefined, stop: stop ? '1' : undefined, key: stop ? (e) => this.cellKey(e, i, key, j === lastEd) : undefined };
        }
        return { ed: true, ro: false, sel: false, id: 'b-' + r.key + '-' + key, l: label, v: (key in shown ? shown[key] : r[key]) ?? '', cls: 'cin' + (t === 'n' ? ' r' : ''), im: t === 'n' ? 'decimal' : 'text',
          w: 'width: ' + (key === 'itemName' ? 190 : w || 90) + 'px', de: key === 'itemName' || (j === lastEd && i === st.rows.length - 1) ? 'keep' : '',
          on: (e) => this.setRow(i, { [key]: e.target.value, ...(byKey[key] || {}) }), key: (e) => this.cellKey(e, i, key, j === lastEd),
          blur: t === 'd' ? (e) => { const m = /^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{2,4}))?$/.exec(String(e.target.value || '').trim()); if (m) { const y = m[3] ? (m[3].length === 2 ? '20' + m[3] : m[3]) : String(new Date().getFullYear()); const z = (x) => String(x).padStart(2, '0'); this.setRow(i, { [key]: z(m[1]) + '-' + z(m[2]) + '-' + y }); } } : () => {} };
      });
      return { n: i + 1, cells, del: () => this.delRow(i) };
    });
    Object.keys(tot).forEach((x) => { tot[x] = x === 'qty' ? r3(tot[x]) : r2(tot[x]); });
    const foot = defs.map((d, j) => {
      const key = d[0]; const dec = d[4];
      if (j === 1) return { v: 'Total', a: '' };
      if (key === 'qty') return { v: inr(tot.qty, 3), a: 'r' };
      if (key === 'pcs' || key === 'cops') return { v: inr(tot[key], 0), a: 'r' };
      const tk = { freightAmt: 'freight', insAmt: 'ins' }[key] || key;
      if (dec === 2 && tk in tot) return { v: key === 'amount' ? inr(tot.amount + tot.tcs, 2) : inr(tot[tk], 2), a: 'r' };
      return { v: '', a: '' };
    });
    const cols = defs.map((d) => ({ l: d[1], a: d[2] === 'n' || (d[2] === 'c' && d[4] !== undefined) ? 'r' : '' }));

    // totals: worked out as the server (taxable + GST + TCS + Amount(+)(-), rounded to the rupee)
    const gst = r2(tot.igst + tot.cgst + tot.sgst); const grand = r2(tot.taxable + gst);
    const addLess = Number(String(f.addLess || '').replace(/,/g, '')) || 0;
    const exact = r2(grand + tot.tcs + addLess); let net = Math.round(exact); let round = r2(net - exact);
    const tdsRate = this.tdsRateNow(); let tds = tdsRate ? Math.round(tot.taxable * tdsRate / 100) : 0;
    // a saved bill, unchanged: the figures it was saved with (an old bill keeps the old software's totals)
    if (keep) { net = Number(doc.netAmount) || 0; round = Number(doc.roundOff) || 0; tds = Number(doc.tdsAmount) || 0; }
    const T = { qty: inr(tot.qty, 3), gross: inr(keep ? Number(doc.grossAmount) || tot.basic : tot.basic, 2), disc: inr(tot.disc, 2), gst: inr(gst, 2), grand: inr(grand, 2), avg: tot.qty ? inr(tot.basic / tot.qty, 2) : '0.00',
      tcs: inr(keep ? doc.tcsAmount ?? tot.tcs : tot.tcs, 2), netTax: inr(gst, 2), taxable: inr(tot.taxable, 2), tdsL: 'TDS ' + (keep ? Number(doc.tdsRate) || 0 : tdsRate || 0) + '%', tds: inr(tds, 2), round: inr(round, 2),
      net: '₹ ' + inr(net, 2), pay: '₹ ' + inr(net - tds, 2), words: words(net) };
    const taxSum = [];
    [...bySlab.entries()].sort((a, b) => a[0] - b[0]).forEach(([g, sl]) => {
      taxSum.push({ l: 'Taxable @ ' + g + '%', v: inr(sl.taxable, 2) });
      if (sl.igst || (inter && !sl.cgst)) taxSum.push({ l: 'IGST ' + g + '%', v: inr(sl.igst, 2) }); else { taxSum.push({ l: 'CGST ' + g / 2 + '%', v: inr(sl.cgst, 2) }); taxSum.push({ l: 'SGST ' + g / 2 + '%', v: inr(sl.sgst, 2) }); }
    });
    if (tot.tcs) taxSum.push({ l: 'TCS ' + tcsRate + '%', v: inr(tot.tcs, 2) });
    if (!taxSum.length) taxSum.push({ l: '—', v: '' });

    // pick list popup
    let pl = { open: false };
    if (st.pl) {
      const mode = st.pl.mode; const cols0 = PICK_COLS[mode];
      const rows = this.plRows(); const cur = Math.min(st.pl.cur || 0, Math.max(0, rows.length - 1));
      const show = rows.slice(0, 500);
      const fmt = (r) => (mode === 'items' ? r : { ...r, dt: this.dmy(r.date), qtyT: inr(r.qty, 3), usedT: inr(r.usedQty, 3), pendT: inr(r.pendingQty, 3), rateT: inr(r.rate, 2), blankNo: '', blankDt: '', blankSt: '', blankBk: '', blankRm: '', chDt: this.dmy(r.challanDate), invDt: this.dmy(r.invDate), netT: inr(r.netAmount, 2), wtT: inr(r.weight, 3) });
      const totals = {}; cols0.forEach((c) => { if (c.t) totals[c.k] = rows.reduce((a, r) => a + (Number(r[c.t]) || 0), 0); });
      const nTick = Object.keys(st.pl.tick || {}).length;
      pl = { open: true, title: mode === 'items' ? 'Item List' : mode === 'salertn' ? 'Sales Bill List - ' + (party ? party.name : '') : k.pick,
        sub: mode === 'items' ? rows.length + ' items' : rows.length + (mode === 'genpur' || mode === 'purrtn' ? ' purchase bill lines' : pur ? ' pending order lines' : mode === 'salertn' ? ' bill lines' : ' pending challans') + (nTick ? ' · ' + nTick + ' ticked' : ''),
        q: st.pl.q, onQ: (e) => this.setState({ pl: { ...this.state.pl, q: e.target.value, cur: 0 } }), key: (e) => this.plKey(e),
        help: mode === 'items' ? '↑ ↓ to move · Enter to pick · Esc to close' : '↑ ↓ to move · Ctrl + Space or click to tick more than one · Enter to pick · Esc to close',
        cols: cols0.map((c) => ({ l: c.l, a: c.a || '' })),
        rows: show.map((r0, i) => { const r = fmt(r0); const tk = mode !== 'items' && st.pl.tick && st.pl.tick[r0.lineId];
          return { cls: (i === cur ? 'cur' : '') + (tk ? ' tk' : ''), pick: (e) => { if (mode !== 'items' && (e.ctrlKey || e.metaKey || nTick)) this.toggleTick(r0); else if (mode === 'items') this.pickItem(st.pl.row, r0); else this.pickLines([r0]); },
            hover: () => { if ((this.state.pl.cur || 0) !== i) this.setState({ pl: { ...this.state.pl, cur: i } }); }, cells: cols0.map((c) => ({ v: r[c.k] === null || r[c.k] === undefined ? '' : String(r[c.k]), a: c.a || '' })) }; }),
        foot: cols0.map((c, i) => ({ v: i === 0 ? 'Total' : c.t ? inr(totals[c.k], c.d ?? 3) : '', a: c.a || '' })),
        has: rows.length > 0, none: rows.length === 0, msg: st.pl.msg || 'Nothing matches', noPick: rows.length === 0, okL: nTick ? 'Select ' + nTick : 'Select',
        ok: () => this.plOk(), close: () => this.setState({ pl: null }), backdrop: (e) => { if (e.target === e.currentTarget) this.setState({ pl: null }); } };
    }

    // outstanding of the party's group
    const cs = st.cs; let cr = { show: false };
    if (cs && f.partyId) {
      const d = cs.d || {}; const fmt0 = (x) => '₹ ' + inr(Math.round(Number(x) || 0), 0); const isG = cs.key[0] === 'g';
      const out = Number(d.outstanding ?? d.balance) || 0; const lim = Number(isG ? d.creditLimit : d.account && d.account.creditLimit) || 0;
      const pct = lim ? Math.round(Math.max(0, out) / lim * 100) : 0; const od = Number(d.overdue) || 0;
      cr = { show: true, whoL: isG ? 'Party group' : 'Party', who: isG ? (d.group ? d.group.name : '…') : party ? party.name : '', sub: isG && d.parties ? '· ' + d.parties + ' parties' : '', whoT: 'Outstanding Group Wise',
        out: cs.loading ? '…' : cs.err ? '—' : fmt0(out), lim: cs.loading ? '…' : lim ? fmt0(lim) : 'No limit', pct: cs.loading || !lim ? '' : pct + '% used',
        bar: 'width: ' + Math.min(100, pct) + '%' + (pct >= 80 ? '; background: #EF4444' : ''), limC: lim && pct >= 100 ? 'kp over' : 'kp',
        due: cs.loading ? '…' : cs.err ? cs.err : od > 0 ? fmt0(od) + ' · ' + d.maxOverdueDays + ' d late' : 'None', dueC: cs.loading || cs.err ? 'kp' : od > 0 ? 'kp due' : 'kp ok' };
    }

    const set = {}; Object.keys(this.blank()).forEach((x) => { set[x] = (e) => this.setF({ [x]: e && e.target ? e.target.value : e }); });
    const pickTo = {}; ['debitAccountId', 'brokerId', 'salesPersonId', 'millId', 'transporterId', 'deliveryPartyId', 'collectionPersonId', 'godownCompanyId', 'policyId'].forEach((x) => { pickTo[x] = (r) => this.setF({ [x]: r ? String(r.id) : '' }); });
    const veh = f.vehicleNo ? L.vehBy.get(String(f.vehicleNo).trim().toUpperCase()) : null;
    const STL = { POSTED: 'Saved', DRAFT: 'Draft', CANCELLED: 'Cancelled', LOCKED: 'Locked', PENDING_APPROVAL: 'Waiting for approval' };
    const stL = doc ? STL[doc.status] || doc.status : 'New';
    const grp = party ? (party.partyGroupName || (party.partyGroupId && L.groupAt.get(party.partyGroupId) ? L.groupAt.get(party.partyGroupId).name : '')) : '';
    const src = doc && doc.source ? (doc.source.type === 'DISPATCH_SCHEDULE' ? 'From schedule ' : doc.source.type === 'SALE_BILL' ? 'Against bill ' : 'Against order ') + doc.source.number : '';
    const books = live ? (lk.books || []).filter((b) => b.voucherType === k.vt).map((b) => ({ v: String(b.id), l: b.name })) : [{ v: '', l: pur ? 'YARN PURCHASE A/C NEW' : 'YARN SALES TAX A/C (UMIYA)' }];
    return {
      theme, recDateL: this.isGS() ? (this.isGRet() ? 'Sal Rtn Date' : 'Sale Date') : 'Rec. Date', daL: this.isGS() ? 'Credit Account' : 'Debit Account', isSale: !pur, isPur: pur, isPurBill: pur && !this.isPRet(), isPRet: this.isPRet(), isGen: this.isGen(), b0Cls: 'orow b0' + (this.isGen() ? ' b0g' : ''),
      // Advance Settings: Reverse Charges (old Pur_AdvSettings) takes the GST off the rows
      setAdv: (e) => { this.setF({ advSettings: e.target.value }); this.setState({ dirty: true }); }, sideKey: k.sideKey, ...this.srVals(), regHref: k.reg + sfx + '.dc.html', regLabel: k.regLabel, backHref: this.backHref(),
      recTitle: isRec ? doc.number : k.newT, recTag: stL, recTagC: isRec ? (doc.status === 'CANCELLED' ? 'tag t-red' : doc.status === 'PENDING_APPROVAL' ? 'tag t-orange' : 'tag t-green') : 'tag', srcTag: src,
      // old BarBtnPendingApporval: the bills of the book waiting for approval (imported from Excel)
      showApproval: pur && !this.isGen() && !this.isPRet(),
      pendingApproval: () => { try { window.localStorage.setItem('yf-pb-tab', 'Approval'); } catch (e) {} this.go('PurchaseBillList' + this.sfx() + '.dc.html'); },
      irnTag: doc && doc.irn ? 'E-invoice' : '', isRec, canEinv: !pur && !!doc && !doc.irn && doc.status !== 'CANCELLED',
      // the old return form has no challan list from Bill No / F3 (OpenChallanList skips SALRTN): Enter on Party Name
      pickTitle: k.pick, openPick: () => this.openPick(), showPick: !ret && !this.isPRet() && (!this.isGen() || this.importsTrans()),
      L: { tcs: pur ? 'TCS Applicability' : 'Is TCS ?', disc: pur ? 'Dis.Amt' : 'Dis Amt', gst: pur ? 'Excise' : 'Gst', grand: pur ? 'Grand Total' : 'Gr. Total', tcsAmt: 'TCS Amt', netTax: pur ? 'Net Vat Amt' : 'Net Tax Amt' },
      f, set, pickTo, lkx: L, cr, pl, cols, grid, foot, T, taxSum, ftCls: 'ft ' + (pur ? 'pur' : 'sal'),
      noRows: grid.length === 0, emptyMsg: this.isGS() || this.isGRet() ? 'Select the party, then enter the items in the grid (F4 on Item Name opens the item list)' : this.kd() === 'genpur' ? 'Select the party (Enter on Party Name lists the transpoter\'s pending purchase bills), or enter the items in the grid' : this.isPRet() ? 'Select the party (Enter on Party Name) to pick its purchase bills from the Pending GRN Challan List' : pur ? 'Select the party, then pick the order from the Pending Purchase Order List (Enter on Party Name or F3)' : ret ? 'Select the party (Enter on Party Name) to pick its bills from the Sales Bill List' : 'Press Enter on Bill No (or F3) to pick from the Pending Challan List',
      gridHint: pur ? 'Enter on the last column adds the next row · F4 on Item Name opens the item list · Ctrl + Del deletes a row' : 'F4 on Item Name opens the item list · Ctrl + Del deletes a row',
      ptyGroup: grp, dueShown: this.dmy(this.dueIso()),
      einv: { irn: doc && doc.irn ? doc.irn : '—', ack: doc && doc.ackNo ? doc.ackNo + (doc.ackDate ? ' · ' + this.dmy(doc.ackDate) : '') : '—' },
      addr: { p: addrOf(party), d: addrOf(dparty) },
      numberShown: f.number || st.nextNo || '', setNumber: (e) => this.setF({ number: e.target.value }),
      setBook: (e) => { const v = e.target.value; this.setF({ bookId: v, tdsRate: null }); if (!this.state.doc) this.peekNumber(v); },
      opt: { books },
      pickParty: (r) => {
        if (!r) { this.setF({ partyId: '' }); return; }
        // old SetPartyEditValues: a blocked party (BlockPartyMst) cannot be billed
        if (r.status === 'BLOCKED') { this.fail(pur ? 'You Can Not Create Bill For Block Party' : 'You Can Not Create Bill / Challan For Block Party'); return; }
        const s0 = (v) => (v === null || v === undefined ? '' : String(v));
        const fromChallan = this.state.rows.some((x) => x.sourceLineId);
        const p = { partyId: String(r.id), tdsRate: null, creditDays: s0(r.creditDays ?? 0) };
        if (pur) {
          // old UpdatePartyDetailsOnEnter: Cr. Days, Agent (when the party has one), Sales Person and Collection Person of the party
          if (r.brokerId) p.brokerId = String(r.brokerId);
          p.salesPersonId = s0(r.salesPersonId); p.collectionPersonId = s0(r.collectionPersonId);
          // a general sale opens no list: old LookUpEditParty_KeyDown sets Delivery Party to the party (IsGrn = 0)
          if (this.isGS()) p.deliveryPartyId = String(r.id);
        } else {
          // old LookUpEditParty_EditValueChanged (GetPartyDetails): Credit Days, Agent, Collection Person, Sales Person and —
          // unless the rows came from a challan — Transpoter and Delivery Party of the party
          p.brokerId = s0(r.brokerId); p.collectionPersonId = s0(r.collectionPersonId); p.salesPersonId = s0(r.salesPersonId);
          if (!fromChallan) { p.deliveryPartyId = String(r.id); if (r.transporterId) p.transporterId = String(r.transporterId); }
          p.isTcs = r.tcsApplicable ? '1' : '0';
        }
        this.setF(p);
        // old: Enter on Party Name opens the pending order list of a new purchase bill (OpenChallanForm); a sale bill's
        // Pending Challan List opens from Bill No (OpenChallanList), not here
        // a general purchase: the party's defaults, then (book ImportTranPurInGenPur) the transpoter's pending purchase bills
        if (this.isGS()) this.genDefaults(r.id);
        else if (this.isGen()) { this.genDefaults(r.id); if (!this.state.doc) setTimeout(() => this.openPick(), 60); }
        // a purchase return: the party's purchase bill lines (old OpenChallanForm in Save mode)
        else if (this.isPRet()) { if (!this.state.doc) setTimeout(() => this.openPick(), 60); }
        else if (pur && !this.state.doc && !this.state.rows.some((x) => x.itemId)) setTimeout(() => this.openPick(), 60);
        // a return: Enter on Party Name opens the party's Sales Bill List (old LookUpEditParty_KeyDown → OpenChallanForm)
        if (ret && !this.state.doc) setTimeout(() => this.openPick(), 60);
      },
      noKey: (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); this.billNoEnter(); } },
      enterMap: ENTER_MAP[this.kd()],
      invKey: (e) => { if (e.key === 'Enter') this.checkInv(); }, invBlur: () => this.checkInv(),
      vehId: veh ? veh.id : null, pickVehicle: (r) => this.setF({ vehicleNo: r ? r.number : '' }),
      toggleHsn: (e) => this.setF({ qtyNoHsn: !!e.target.checked }),
      // old DateEditInvDt_Leave: the party's invoice cannot be dated after the bill is received
      setDate: (v) => { const m = this.outOfYear(this.iso(v)); if (m) { this.setState({ f: { ...this.state.f, date: this.today() }, note: m, err: true }); this.focusId('b-dt'); return; } this.setF({ date: v }); },
      setInvDate: (v) => { const a = this.iso(v), b = this.iso(this.state.f.date); if (a && b && a > b) { this.setState({ f: { ...this.state.f, invDate: '' }, note: 'Invoice Date Gater Then Bill Date', err: true }); this.focusId('b-idt'); return; } this.setF({ invDate: v }); },
      note: st.note, noteCls: st.err ? 'tag t-red' : 'muted', busy: !!st.busy, saveLabel: st.busy ? 'Saving…' : 'Save',
      save: () => this.save(), remove: () => this.remove(), cancel: () => this.cancel(), einvoice: () => this.einvoice(),
      print: () => { if (doc) try { window.open('/print/' + k.slug + '/' + doc.id, '_blank'); } catch (e) {} },
      // old toolbar Upload Document (FrmFileUpload): the files kept against this saved bill
      ud: doc && st.ud === doc.id ? { id: doc.id, title: k.title + ' ' + doc.number, close: () => this.setState({ ud: false }) } : null,
      openUd: () => { if (doc) this.setState({ ud: doc.id }); }
    };
  }
}

/* ----- view ----- */
class BillEntryView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        <style>{CSS}</style>
      <div className={`app ${v.theme ?? ""}`} data-entry="1" data-enter-map={v.enterMap}>
        <div className="sbw">
          <Sidebar active={v.sideKey} />
        </div>
        <div className={`main ${v.bootCls ?? ""}`}>
          <header className="hdr">
            <div className="bc">
              <DcLink className="m" href={v.regHref}>
                {v.regLabel}
              </DcLink>
              <span className="m">
                /
              </span>
              <span>
                {v.recTitle}
              </span>
              <span className={v.recTagC}>
                {v.recTag}
              </span>
              {v.srcTag ? (
                <>
                  <span className="tag t-blue">
                    {v.srcTag}
                  </span>
                </>
              ) : null}
              {v.irnTag ? (
                <>
                  <span className="tag t-green">
                    {v.irnTag}
                  </span>
                </>
              ) : null}
            </div>
            {v.showApproval ? (
              <>
                <button className="btn gh" type="button" onClick={v.pendingApproval} data-enter="skip" title="Purchase bills waiting for approval (brought in by Import Excel Data)">
                  Pending Approval
                </button>
              </>
            ) : null}
            {' '}
            {v.showPick ? (
              <>
                <button className="btn gh" type="button" onClick={v.openPick} data-enter="skip" title={`${v.pickTitle ?? ""} (F3)`}>
                  {v.pickTitle}{" "}
                  <kbd>
                    F3
                  </kbd>
                </button>
              </>
            ) : null}
            <div className="rnav" role="group" aria-label="Records of this book">
              <button className="nb" type="button" onClick={v.nav?.first} disabled={v.nav?.off} title="First of this book (Ctrl+Home)" aria-label="First" data-enter="skip">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M6 5v14M18 6l-7 6 7 6" />
                </svg>
              </button>
              {' '}
              <button className="nb" type="button" onClick={v.nav?.prev} disabled={v.nav?.off} title="Previous (Ctrl+PgUp)" aria-label="Previous" data-enter="skip">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m15 6-6 6 6 6" />
                </svg>
              </button>
              {' '}
              <span className="np" title="Position in the book (by date)">
                {v.nav?.pos}
              </span>
              {' '}
              <button className="nb" type="button" onClick={v.nav?.next} disabled={v.nav?.off} title="Next (Ctrl+PgDn)" aria-label="Next" data-enter="skip">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m9 6 6 6-6 6" />
                </svg>
              </button>
              {' '}
              <button className="nb" type="button" onClick={v.nav?.last} disabled={v.nav?.off} title="Last of this book (Ctrl+End)" aria-label="Last" data-enter="skip">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M18 5v14M6 6l7 6-7 6" />
                </svg>
              </button>
            </div>
            <DcLink className="btn gh" href={v.regHref} data-enter="skip" title="The register (Alt+H)">
              Show Records
            </DcLink>
          </header>
          <div className="body">
            <section className="ohd" aria-label="Bill details">
              {v.cr?.show ? (
                <>
                  <div className="crd" role="status" aria-live="polite">
                    <span className="who" title={v.cr?.whoT}>
                      {v.cr?.whoL}{" "}
                      <b>
                        {v.cr?.who}
                      </b>
                      {" "}{v.cr?.sub}
                    </span>
                    <span className="kp">
                      <span>
                        Outstanding
                      </span>
                      <b>
                        {v.cr?.out}
                      </b>
                    </span>
                    <span className={v.cr?.limC}>
                      <span>
                        Credit limit
                      </span>
                      <b>
                        {v.cr?.lim}
                      </b>
                      <span className="mt" aria-hidden="true">
                        <i style={sx(v.cr?.bar)} />
                      </span>
                      <span>
                        {v.cr?.pct}
                      </span>
                    </span>
                    <span className={v.cr?.dueC}>
                      <span>
                        Due payment
                      </span>
                      <b>
                        {v.cr?.due}
                      </b>
                    </span>
                  </div>
                </>
              ) : null}
              <div className={v.b0Cls}>
                <div className="oc">
                  <label htmlFor="b-bk">
                    Book Name
                  </label>
                  <select id="b-bk" className="fi" value={v.f?.bookId} onChange={v.setBook}>
                    {(v.opt?.books || []).map((o, $index) => (
                      <Fragment key={$index}>
                        <option value={o?.v}>
                          {o?.l}
                        </option>
                      </Fragment>
                    ))}
                  </select>
                </div>
                {v.isGen ? (
                  <>
                    <div className="oc">
                      <label htmlFor="b-adv">
                        Advance Settings
                      </label>
                      <select id="b-adv" className="fi" value={v.f?.advSettings} onChange={v.setAdv} style={{"maxWidth":"160px"}}>
                        <option value="0">
                          None
                        </option>
                        <option value="1">
                          Reverse Charges
                        </option>
                      </select>
                    </div>
                  </>
                ) : null}
                <div className="oc">
                  <label htmlFor="b-tcs">
                    {v.L?.tcs}
                  </label>
                  <select id="b-tcs" className="fi" value={v.f?.isTcs} onChange={v.set?.isTcs} style={{"maxWidth":"120px"}}>
                    <option value="0">
                      No
                    </option>
                    <option value="1">
                      Yes
                    </option>
                  </select>
                </div>
              </div>
              {v.isSale ? (
                <>
                  <div className="orow sb1">
                    <div className="oc">
                      <label htmlFor="b-no">
                        Bill No
                      </label>
                      <input id="b-no" className="fi" type="text" value={v.numberShown} onChange={v.setNumber} onKeyDown={v.noKey} data-enter="keep" autoComplete="off" />
                    </div>
                    <div className="oc">
                      <label htmlFor="b-dt">
                        Bill Date
                      </label>
                      <div className="fw dtw">
                        <DateField fid="b-dt" cls="fi" value={v.f?.date} onChange={v.setDate} aria="Bill Date" />
                      </div>
                    </div>
                    <div className="oc">
                      <label htmlFor="b-dp">
                        Delivery Party
                      </label>
                      <div className="fw">
                        <Lookup fid="b-dp" cls="fi" rows={v.lkx?.delParties} cols={v.lkx?.partyCols} value={v.f?.deliveryPartyId} onPick={v.pickTo?.deliveryPartyId} ph="Delivery party" noun="party" />
                      </div>
                    </div>
                    <div className="oc">
                      <label htmlFor="b-sp">
                        Sales Person
                      </label>
                      <div className="fw">
                        <Lookup fid="b-sp" cls="fi" rows={v.lkx?.salesPersons} cols={v.lkx?.personCols} value={v.f?.salesPersonId} onPick={v.pickTo?.salesPersonId} ph="Sales person" noun="sales person" />
                      </div>
                    </div>
                    <div className="oc">
                      <label htmlFor="b-cd">
                        Credit Days
                      </label>
                      <input id="b-cd" className="fi r" type="text" inputMode="numeric" value={v.f?.creditDays} onChange={v.set?.creditDays} />
                    </div>
                  </div>
                  <div className="orow sb2">
                    <div className="oc">
                      <label htmlFor="b-pt">
                        Party Name
                        <i>
                          *
                        </i>
                      </label>
                      <div className="fw">
                        <Lookup fid="b-pt" cls="fi" rows={v.lkx?.parties} cols={v.lkx?.partyCols} value={v.f?.partyId} onPick={v.pickParty} ph="Party" noun="party" />
                      </div>
                    </div>
                    <div className="oc">
                      <label htmlFor="b-ag">
                        Agent
                      </label>
                      <div className="fw">
                        <Lookup fid="b-ag" cls="fi" rows={v.lkx?.brokers} cols={v.lkx?.personCols} value={v.f?.brokerId} onPick={v.pickTo?.brokerId} ph="Agent" noun="agent" />
                      </div>
                    </div>
                    <div className="oc">
                      <label htmlFor="b-pg">
                        Pty.Group
                      </label>
                      <input id="b-pg" className="fi" type="text" value={v.ptyGroup} readOnly tabIndex="-1" />
                    </div>
                    <div className="oc">
                      <span className="duel">
                        {"Due Date : "}
                        <b>
                          {v.dueShown}
                        </b>
                      </span>
                    </div>
                  </div>
                </>
              ) : null}
              {' '}
              {v.isPur ? (
                <>
                  <div className="orow pb1">
                    <div className="oc">
                      <label htmlFor="b-no">
                        Entry No
                      </label>
                      <input id="b-no" className="fi" type="text" value={v.numberShown} onChange={v.setNumber} onKeyDown={v.noKey} data-enter="keep" autoComplete="off" />
                    </div>
                    <div className="oc">
                      <label htmlFor="b-dt">
                        {v.recDateL}
                      </label>
                      <div className="fw dtw">
                        <DateField fid="b-dt" cls="fi" value={v.f?.date} onChange={v.setDate} aria={v.recDateL} />
                      </div>
                    </div>
                    <div className="oc">
                      <label htmlFor="b-dp">
                        Delivery Party
                      </label>
                      <div className="fw">
                        <Lookup fid="b-dp" cls="fi" rows={v.lkx?.delParties} cols={v.lkx?.partyCols} value={v.f?.deliveryPartyId} onPick={v.pickTo?.deliveryPartyId} ph="Delivery party" noun="party" />
                      </div>
                    </div>
                    <div className="oc">
                      <label htmlFor="b-ag">
                        Agent
                      </label>
                      <div className="fw">
                        <Lookup fid="b-ag" cls="fi" rows={v.lkx?.brokers} cols={v.lkx?.personCols} value={v.f?.brokerId} onPick={v.pickTo?.brokerId} ph="Agent" noun="agent" />
                      </div>
                    </div>
                    <div className="oc">
                      <label htmlFor="b-do">
                        D.O. No
                      </label>
                      <input id="b-do" className="fi" type="text" value={v.f?.doNo} onChange={v.set?.doNo} />
                    </div>
                  </div>
                  <div className="orow pb2">
                    <div className="oc">
                      <label htmlFor="b-pt">
                        Party Name
                        <i>
                          *
                        </i>
                      </label>
                      <div className="fw">
                        <Lookup fid="b-pt" cls="fi" rows={v.lkx?.parties} cols={v.lkx?.partyCols} value={v.f?.partyId} onPick={v.pickParty} ph="Party" noun="party" />
                      </div>
                    </div>
                    <div className="oc">
                      <label htmlFor="b-inv">
                        Inv No
                      </label>
                      <input id="b-inv" className="fi" type="text" value={v.f?.invNo} onChange={v.set?.invNo} onKeyDown={v.invKey} onBlur={v.invBlur} autoComplete="off" />
                    </div>
                    <div className="oc">
                      <label htmlFor="b-idt">
                        Inv. Dt.
                      </label>
                      <div className="fw dtw">
                        <DateField fid="b-idt" cls="fi" value={v.f?.invDate} onChange={v.setInvDate} aria="Inv. Dt." />
                      </div>
                    </div>
                    <div className="oc">
                      <label htmlFor="b-sp">
                        Sales Person
                      </label>
                      <div className="fw">
                        <Lookup fid="b-sp" cls="fi" rows={v.lkx?.salesPersons} cols={v.lkx?.personCols} value={v.f?.salesPersonId} onPick={v.pickTo?.salesPersonId} ph="Sales person" noun="sales person" />
                      </div>
                    </div>
                    <div className="oc">
                      <label htmlFor="b-cd">
                        Cr. Days
                      </label>
                      <input id="b-cd" className="fi r" type="text" inputMode="numeric" value={v.f?.creditDays} onChange={v.set?.creditDays} />
                    </div>
                    <div className="oc">
                      <label htmlFor="b-due">
                        Due Date
                      </label>
                      <input id="b-due" className="fi" type="text" value={v.dueShown} readOnly tabIndex="-1" />
                    </div>
                  </div>
                </>
              ) : null}
            </section>
            <section className="items" aria-label="Item selection">
              <div className="cap">
                <b>
                  Item Selection
                </b>
                <span>
                  {v.gridHint}
                </span>
              </div>
              <div className="tw">
                <table>
                  <thead>
                    <tr>
                      <th className="n">
                        #
                      </th>
                      {(v.cols || []).map((c, $index) => (
                        <Fragment key={$index}>
                          <th className={c?.a}>
                            {c?.l}
                          </th>
                        </Fragment>
                      ))}
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {(v.grid || []).map((g, $index) => (
                      <Fragment key={$index}>
                        <tr>
                          <td className="n">
                            {g?.n}
                          </td>
                          {(g?.cells || []).map((x, $index) => (
                            <Fragment key={$index}>
                              {x?.ed ? (
                                <>
                                  <td>
                                    <input id={x?.id} className={x?.cls} type="text" inputMode={x?.im} aria-label={x?.l} value={x?.v} onChange={x?.on} onKeyDown={x?.key} onBlur={x?.blur} style={sx(x?.w)} data-enter={x?.de} autoComplete="off" />
                                  </td>
                                </>
                              ) : null}
                              {x?.ro ? (
                                <>
                                  <td id={x?.id} className={x?.cls} tabIndex={x?.ti} data-stop={x?.stop} onKeyDown={x?.key}>
                                    {x?.v}
                                  </td>
                                </>
                              ) : null}
                              {x?.sel ? (
                                <>
                                  <td>
                                    <select id={x?.id} className="cin" aria-label={x?.l} value={x?.v} onChange={x?.on} onKeyDown={x?.key} style={sx(x?.w)}>
                                      {(x?.opts || []).map((o, $index) => (
                                        <Fragment key={$index}>
                                          <option value={o?.v}>
                                            {o?.t}
                                          </option>
                                        </Fragment>
                                      ))}
                                    </select>
                                  </td>
                                </>
                              ) : null}
                            </Fragment>
                          ))}
                          <td>
                            <button className="del" type="button" tabIndex="-1" onClick={g?.del} title="Delete this row (Ctrl + Del)" aria-label="Delete row">
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                                <path d="M6 6l12 12M18 6L6 18" />
                              </svg>
                            </button>
                          </td>
                        </tr>
                      </Fragment>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td />
                      {(v.foot || []).map((x, $index) => (
                        <Fragment key={$index}>
                          <td className={x?.a}>
                            {x?.v}
                          </td>
                        </Fragment>
                      ))}
                      <td />
                    </tr>
                  </tfoot>
                </table>
                {v.noRows ? (
                  <>
                    <div className="gempty">
                      {v.emptyMsg}
                    </div>
                  </>
                ) : null}
              </div>
            </section>
            <section className={v.ftCls} aria-label="Totals">
              {v.isPur ? (
                <>
                  <div className="oc" style={{"flexDirection":"column","alignItems":"stretch","gap":"4px"}}>
                    <label htmlFor="b-rm" style={{"fontSize":"12px","color":"var(--t3)"}}>
                      Remark
                    </label>
                    <textarea id="b-rm" className="fi" value={v.f?.remark} onChange={v.set?.remark} />
                  </div>
                </>
              ) : null}
              <div className="box">
                <h4>
                  Tax Summary
                </h4>
                <table>
                  <tbody>
                    {(v.taxSum || []).map((t, $index) => (
                      <Fragment key={$index}>
                        <tr>
                          <td className="k">
                            {t?.l}
                          </td>
                          <td className="r">
                            {t?.v}
                          </td>
                        </tr>
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="box">
                <h4>
                  Other Details
                </h4>
                <table>
                  <tbody>
                    {v.isSale ? (
                      <>
                        <tr>
                          <td className="k">
                            Transpoter
                          </td>
                          <td>
                            <Lookup fid="b-tr" cls="cin" rows={v.lkx?.transporters} cols={v.lkx?.transCols} value={v.f?.transporterId} onPick={v.pickTo?.transporterId} ph="Transporter" noun="transporter" />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            Tran Doc No.
                          </td>
                          <td>
                            <input className="cin" type="text" aria-label="Tran Doc No." value={v.f?.tranDocNo} onChange={v.set?.tranDocNo} />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            Tran Doc Dt.
                          </td>
                          <td>
                            <DateField fid="b-tdd" cls="cin" value={v.f?.tranDocDate} onChange={v.set?.tranDocDate} aria="Tran Doc Dt." />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            L.R. No
                          </td>
                          <td>
                            <input className="cin" type="text" aria-label="L.R. No" value={v.f?.lrNo} onChange={v.set?.lrNo} />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            L.R. Dt
                          </td>
                          <td>
                            <DateField fid="b-lrd" cls="cin" value={v.f?.lrDate} onChange={v.set?.lrDate} aria="L.R. Dt" />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            Driver Name
                          </td>
                          <td>
                            <input className="cin" type="text" aria-label="Driver Name" value={v.f?.driverName} onChange={v.set?.driverName} />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            Driver License
                          </td>
                          <td>
                            <input className="cin" type="text" aria-label="Driver License" value={v.f?.driverLicense} onChange={v.set?.driverLicense} />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            Order No
                          </td>
                          <td>
                            <input id="b-ono" className="cin" type="text" aria-label="Order No" value={v.f?.orderNo} onChange={v.set?.orderNo} />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            Order Dt
                          </td>
                          <td>
                            <DateField fid="b-odt" cls="cin" value={v.f?.orderDate} onChange={v.set?.orderDate} aria="Order Dt" />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            Eway Bill No
                          </td>
                          <td>
                            <input className="cin" type="text" aria-label="Eway Bill No" value={v.f?.ewbNo} onChange={v.set?.ewbNo} />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            Vehical No
                          </td>
                          <td>
                            <Lookup fid="b-vh" cls="cin" rows={v.lkx?.vehicles} cols={v.lkx?.vehCols} lk="number" value={v.vehId} text={v.f?.vehicleNo} onPick={v.pickVehicle} ph="Vehical No" noun="vehicle" />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            Adj Bill No
                          </td>
                          <td>
                            <input className="cin" type="text" aria-label="Adj Bill No" value={v.f?.adjBillNo} onChange={v.set?.adjBillNo} />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            Adj Bill Dt
                          </td>
                          <td>
                            <DateField fid="b-abd" cls="cin" value={v.f?.adjBillDate} onChange={v.set?.adjBillDate} aria="Adj Bill Dt" />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            Supplier No
                          </td>
                          <td>
                            <Lookup fid="b-ml" cls="cin" rows={v.lkx?.suppliers} cols={v.lkx?.millCols} value={v.f?.millId} onPick={v.pickTo?.millId} ph="Supplier" noun="supplier" />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            Collection Person
                          </td>
                          <td>
                            <Lookup fid="b-cp" cls="cin" rows={v.lkx?.collectors} cols={v.lkx?.personCols} value={v.f?.collectionPersonId} onPick={v.pickTo?.collectionPersonId} ph="Collection person" noun="collection person" />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            IRN No
                          </td>
                          <td className="c" style={{"maxWidth":"220px","overflow":"hidden","textOverflow":"ellipsis"}}>
                            {v.einv?.irn}
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            Ack No / Date
                          </td>
                          <td className="c">
                            {v.einv?.ack}
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            No of Parcel
                          </td>
                          <td>
                            <input className="cin r" type="text" inputMode="numeric" aria-label="No of Parcel" value={v.f?.parcels} onChange={v.set?.parcels} />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            P.O. No
                          </td>
                          <td>
                            <input className="cin" type="text" aria-label="P.O. No" value={v.f?.poNo} onChange={v.set?.poNo} />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            Godown
                          </td>
                          <td>
                            <Lookup fid="b-gd" cls="cin" rows={v.lkx?.godownPersons} cols={v.lkx?.nameCols} value={v.f?.godownCompanyId} onPick={v.pickTo?.godownCompanyId} ph="Godown" noun="godown" />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            Haste
                          </td>
                          <td>
                            <input className="cin" type="text" aria-label="Haste" value={v.f?.haste} onChange={v.set?.haste} />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            Parcel No
                          </td>
                          <td>
                            <input className="cin" type="text" aria-label="Parcel No" value={v.f?.parcelNo} onChange={v.set?.parcelNo} />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            Policy No
                          </td>
                          <td>
                            <Lookup fid="b-pol" cls="cin" rows={v.lkx?.policies} cols={v.lkx?.nameCols} value={v.f?.policyId} onPick={v.pickTo?.policyId} ph="Policy No" noun="policy" />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            Currency
                          </td>
                          <td>
                            <select id="b-cur" className="cin" aria-label="Currency" value={v.f?.currency} onChange={v.set?.currency}>
                              <option value="" />
                              {(v.lkx?.currencies || []).map((c, $index) => (
                                <Fragment key={$index}>
                                  <option value={c?.code}>
                                    {c?.code}
                                  </option>
                                </Fragment>
                              ))}
                            </select>
                          </td>
                        </tr>
                      </>
                    ) : null}
                    {v.isPRet ? (
                      <>
                        <tr>
                          <td className="k">
                            Transpoter
                          </td>
                          <td>
                            <Lookup fid="b-tr" cls="cin" rows={v.lkx?.transporters} cols={v.lkx?.transCols} value={v.f?.transporterId} onPick={v.pickTo?.transporterId} ph="Transporter" noun="transporter" />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            L.R. No.
                          </td>
                          <td>
                            <input className="cin" type="text" aria-label="L.R. No." value={v.f?.lrNo} onChange={v.set?.lrNo} />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            L.R. Date
                          </td>
                          <td>
                            <DateField fid="b-lrd" cls="cin" value={v.f?.lrDate} onChange={v.set?.lrDate} aria="L.R. Date" />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            No Of Parcel
                          </td>
                          <td>
                            <input className="cin r" type="text" inputMode="numeric" aria-label="No Of Parcel" value={v.f?.parcels} onChange={v.set?.parcels} />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            Driver Name
                          </td>
                          <td>
                            <input className="cin" type="text" aria-label="Driver Name" value={v.f?.driverName} onChange={v.set?.driverName} />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            Driver License No
                          </td>
                          <td>
                            <input className="cin" type="text" aria-label="Driver License No" value={v.f?.driverLicense} onChange={v.set?.driverLicense} />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            Supplier P.O. No
                          </td>
                          <td>
                            <input className="cin" type="text" aria-label="Supplier P.O. No" value={v.f?.suppPoNo} onChange={v.set?.suppPoNo} />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            Supplier P.O. Date
                          </td>
                          <td>
                            <DateField fid="b-spd" cls="cin" value={v.f?.suppPoDate} onChange={v.set?.suppPoDate} aria="Supplier P.O. Date" />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            Eway Bill No
                          </td>
                          <td>
                            <input className="cin" type="text" aria-label="Eway Bill No" value={v.f?.ewbNo} onChange={v.set?.ewbNo} />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            Adj Bill No
                          </td>
                          <td>
                            <input className="cin" type="text" aria-label="Adj Bill No" value={v.f?.adjBillNo} onChange={v.set?.adjBillNo} />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            Adj Bill Dt
                          </td>
                          <td>
                            <DateField fid="b-abd" cls="cin" value={v.f?.adjBillDate} onChange={v.set?.adjBillDate} aria="Adj Bill Dt" />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            Vehical No
                          </td>
                          <td>
                            <Lookup fid="b-vh" cls="cin" rows={v.lkx?.vehicles} cols={v.lkx?.vehCols} lk="number" value={v.vehId} text={v.f?.vehicleNo} onPick={v.pickVehicle} ph="Vehical No" noun="vehicle" />
                          </td>
                        </tr>
                      </>
                    ) : null}
                    {v.isPurBill ? (
                      <>
                        <tr>
                          <td className="k">
                            Transpoter
                          </td>
                          <td>
                            <Lookup fid="b-tr" cls="cin" rows={v.lkx?.transporters} cols={v.lkx?.transCols} value={v.f?.transporterId} onPick={v.pickTo?.transporterId} ph="Transporter" noun="transporter" />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            L.R. No
                          </td>
                          <td>
                            <input className="cin" type="text" aria-label="L.R. No" value={v.f?.lrNo} onChange={v.set?.lrNo} />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            L.R. Dt
                          </td>
                          <td>
                            <DateField fid="b-lrd" cls="cin" value={v.f?.lrDate} onChange={v.set?.lrDate} aria="L.R. Dt" />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            Vehical No
                          </td>
                          <td>
                            <Lookup fid="b-vh" cls="cin" rows={v.lkx?.vehicles} cols={v.lkx?.vehCols} lk="number" value={v.vehId} text={v.f?.vehicleNo} onPick={v.pickVehicle} ph="Vehical No" noun="vehicle" />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            Driver Name
                          </td>
                          <td>
                            <input className="cin" type="text" aria-label="Driver Name" value={v.f?.driverName} onChange={v.set?.driverName} />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            Eway Bill No
                          </td>
                          <td>
                            <input className="cin" type="text" aria-label="Eway Bill No" value={v.f?.ewbNo} onChange={v.set?.ewbNo} />
                          </td>
                        </tr>
                        <tr>
                          <td className="k">
                            Collection Person
                          </td>
                          <td>
                            <Lookup fid="b-cp" cls="cin" rows={v.lkx?.collectors} cols={v.lkx?.personCols} value={v.f?.collectionPersonId} onPick={v.pickTo?.collectionPersonId} ph="Collection person" noun="collection person" />
                          </td>
                        </tr>
                      </>
                    ) : null}
                  </tbody>
                </table>
              </div>
              <div className="tot">
                <div className="trow t5">
                  <div className="oc">
                    <label>
                      Qty.
                    </label>
                    <span className="tv">
                      {v.T?.qty}
                    </span>
                  </div>
                  <div className="oc">
                    <label>
                      Gross. Amt
                    </label>
                    <span className="tv">
                      {v.T?.gross}
                    </span>
                  </div>
                  <div className="oc">
                    <label>
                      {v.L?.disc}
                    </label>
                    <span className="tv">
                      {v.T?.disc}
                    </span>
                  </div>
                  <div className="oc">
                    <label>
                      {v.L?.gst}
                    </label>
                    <span className="tv">
                      {v.T?.gst}
                    </span>
                  </div>
                  <div className="oc">
                    <label>
                      {v.L?.grand}
                    </label>
                    <span className="tv">
                      {v.T?.grand}
                    </span>
                  </div>
                </div>
                <div className="trow t4">
                  <div className="oc">
                    <label>
                      Avg Rate
                    </label>
                    <span className="tv">
                      {v.T?.avg}
                    </span>
                  </div>
                  <div className="oc">
                    <label>
                      {v.L?.tcsAmt}
                    </label>
                    <span className="tv">
                      {v.T?.tcs}
                    </span>
                  </div>
                  <div className="oc">
                    <label>
                      {v.L?.netTax}
                    </label>
                    <span className="tv">
                      {v.T?.netTax}
                    </span>
                  </div>
                  {v.isPur ? (
                    <>
                      <div className="oc">
                        <label>
                          {v.T?.tdsL}
                        </label>
                        <span className="tv">
                          {v.T?.tds}
                        </span>
                      </div>
                    </>
                  ) : null}
                  {' '}
                  {v.isSale ? (
                    <>
                      <div className="oc">
                        <label>
                          Taxable Amt
                        </label>
                        <span className="tv">
                          {v.T?.taxable}
                        </span>
                      </div>
                    </>
                  ) : null}
                </div>
                <div className="trow t4">
                  <div className="oc">
                    <label>
                      Round Off
                    </label>
                    <span className="tv">
                      {v.T?.round}
                    </span>
                  </div>
                  <div className="oc">
                    <label htmlFor="b-al">
                      Amount.(+)(-)
                    </label>
                    <input id="b-al" className="fi r" type="text" inputMode="decimal" value={v.f?.addLess} onChange={v.set?.addLess} />
                  </div>
                  <div className="oc">
                    <label htmlFor="b-net">
                      Net Amount
                    </label>
                    <span id="b-net" className="tv big" tabIndex="0" data-stop="1">
                      {v.T?.net}
                    </span>
                  </div>
                  {v.isPur ? (
                    <>
                      <div className="oc">
                        <label>
                          Payable
                        </label>
                        <span className="tv">
                          {v.T?.pay}
                        </span>
                      </div>
                    </>
                  ) : null}
                  {' '}
                  {v.isSale ? (
                    <>
                      <div className="oc">
                        <label htmlFor="b-rm2">
                          Remark
                        </label>
                        <input id="b-rm2" className="fi" type="text" value={v.f?.remark} onChange={v.set?.remark} />
                      </div>
                    </>
                  ) : null}
                </div>
                <div className="words">
                  {v.T?.words}
                </div>
                {v.isGen ? (
                  <>
                    <div className="oc dacc">
                      <label htmlFor="b-da">
                        {v.daL}
                      </label>
                      <div className="fw">
                        <Lookup fid="b-da" cls="fi" rows={v.lkx?.debitAccounts} cols={v.lkx?.partyCols} value={v.f?.debitAccountId} onPick={v.pickTo?.debitAccountId} ph="Debit account" noun="account" />
                      </div>
                    </div>
                  </>
                ) : null}
                {' '}
                {v.isSale ? (
                  <>
                    <label className="chk">
                      <input type="checkbox" checked={v.f?.qtyNoHsn} onChange={v.toggleHsn} data-enter="skip" />
                      {" Qty Not Effect In GST HSN Summary"}
                    </label>
                  </>
                ) : null}
              </div>
            </section>
          </div>
          <div className="act">
            <span className={`${v.noteCls ?? ""} note`} role="status" title={v.note}>
              {v.note}
            </span>
            <div style={{"flex":"1"}} />
            {v.isRec ? (
              <>
                <button className="btn" type="button" onClick={v.openUd} data-enter="skip">
                  Upload Document
                </button>
                {' '}
                <button className="btn" type="button" onClick={v.print} data-enter="skip">
                  Print
                </button>
              </>
            ) : null}
            {' '}
            {v.canEinv ? (
              <>
                <button className="btn" type="button" onClick={v.einvoice} disabled={v.busy} data-enter="skip">
                  E-Invoice
                </button>
              </>
            ) : null}
            {' '}
            <button className="btn pr" type="button" onClick={v.save} disabled={v.busy} data-save="1">
              {v.saveLabel}{" "}
              <kbd>
                F2
              </kbd>
            </button>
            {' '}
            <button className="btn no" type="button" onClick={v.remove} disabled={v.busy} data-enter="skip">
              Delete
            </button>
            {' '}
            <button className="btn" type="button" onClick={v.cancel} data-enter="skip">
              Cancel
            </button>
            {' '}
            <DcLink className="btn gh" href={v.backHref} data-enter="skip">
              {"Close "}
              <kbd>
                Esc
              </kbd>
            </DcLink>
          </div>
          <div className="addr">
            <span>
              {"Party: "}
              <b>
                {v.addr?.p}
              </b>
            </span>
            <span>
              {"Delivery Party: "}
              <b>
                {v.addr?.d}
              </b>
            </span>
          </div>
        </div>
        <div className="aiw">
          <Assistant page={v.sideKey} />
        </div>
        {v.pl?.open ? (
          <>
            <div className="ov" onMouseDown={v.pl?.backdrop}>
              <div className="dlg lw" role="dialog" aria-modal="true" aria-label={v.pl?.title}>
                <div className="dh">
                  <b>
                    {v.pl?.title}
                  </b>
                  <span>
                    {v.pl?.sub}
                  </span>
                  <input id="pl-q" className="fi sq" type="search" placeholder="Search party, order, item, brand, lot…" value={v.pl?.q} onChange={v.pl?.onQ} onKeyDown={v.pl?.key} autoComplete="off" />
                </div>
                <div className="db">
                  {v.pl?.has ? (
                    <>
                      <div className="tw lt">
                        <table>
                          <thead>
                            <tr>
                              {(v.pl?.cols || []).map((c, $index) => (
                                <Fragment key={$index}>
                                  <th className={c?.a}>
                                    {c?.l}
                                  </th>
                                </Fragment>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {(v.pl?.rows || []).map((r, $index) => (
                              <Fragment key={$index}>
                                <tr className={r?.cls} onClick={r?.pick} onMouseEnter={r?.hover}>
                                  {(r?.cells || []).map((x, $index) => (
                                    <Fragment key={$index}>
                                      <td className={x?.a}>
                                        {x?.v}
                                      </td>
                                    </Fragment>
                                  ))}
                                </tr>
                              </Fragment>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr>
                              {(v.pl?.foot || []).map((x, $index) => (
                                <Fragment key={$index}>
                                  <td className={x?.a}>
                                    {x?.v}
                                  </td>
                                </Fragment>
                              ))}
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    </>
                  ) : null}
                  {v.pl?.none ? (
                    <>
                      <div className="pempty">
                        {v.pl?.msg}
                      </div>
                    </>
                  ) : null}
                </div>
                <div className="df">
                  <span className="muted">
                    {v.pl?.help}
                  </span>
                  <span style={{"flex":"1"}} />
                  <button className="btn gh" type="button" onClick={v.pl?.close}>
                    {"Close "}
                    <kbd>
                      Esc
                    </kbd>
                  </button>
                  <button className="btn pr" type="button" onClick={v.pl?.ok} disabled={v.pl?.noPick}>
                    {v.pl?.okL}{" "}
                    <kbd>
                      Enter
                    </kbd>
                  </button>
                </div>
              </div>
            </div>
          </>
        ) : null}
        {v.ud ? <UploadDocument entity="voucher" id={v.ud.id} title={v.ud.title} onClose={v.ud.close} /> : null}
      </div>
      </>
    );
  }
}

export default function BillEntry(props) {
  const theme = useTheme();
  return <BillEntryView {...props} theme={theme} />;
}
