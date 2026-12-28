/* eslint-disable */
// MasterForm — converted 1:1 from the YarnFlow design (MasterForm.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme, DcLink, sx } from '@/dc/runtime';
import Assistant from '@/components/Assistant/Assistant';
import Lookup from '@/components/Lookup/Lookup';
import Sidebar from '@/components/Sidebar/Sidebar';
import UploadDocument from '@/components/UploadDocument/UploadDocument';

import CSS from './MasterForm.css?raw';

/* ----- screen logic (same as the design) ----- */
/**
 * The old software's masters that have no screen of their own here, each as its old form: the fields on top, Save (F2) /
 * Delete / Cancel / Close (Esc), and "Show Record" — every record below; a click (or double-click) brings it up to change.
 * Which master is shown comes from the link: MasterForm.dc.html#areas, #tds, #opening …
 *  FrmCostCenter: Area, City, State, Country, Grade, Twist, Design, Brand, Vehical, Cost Center
 *  FrmValues:     Item Group, Unit, Narration, Item Main Group, GoDown
 *  FrmBrokerMst:  Broker, Party Group, Collection Person, Sales Person, Company Godown
 *  FrmTDSMaster, FrmTaxMaster (with its Tax Details), FrmBranch, FrmLotMaster, FrmMergeMaster, FrmBlockParty,
 *  Item + Brand + Grade Wise Rate, Book Master; and the grids FrmOpeningBal (Opening Master) and FrmCapitalAccountRatio.
 */
const F = (k, l, o) => ({ k, l, ...(o || {}) });
// the old State list of these forms (GstStateMst)
const GSTS = [['', ''], ['35', 'Andaman and Nicobar Islands'], ['28', 'Andhra Pradesh'], ['37', 'Andhra Pradesh (New)'], ['12', 'Arunachal Pradesh'], ['18', 'Assam'], ['10', 'Bihar'], ['4', 'Chandigarh'], ['22', 'Chhattisgarh'], ['26', 'Dadra and Nagar Haveli'], ['25', 'Daman and Diu'], ['7', 'Delhi'], ['30', 'Goa'], ['24', 'Gujarat'], ['6', 'Haryana'], ['2', 'Himachal Pradesh'], ['1', 'Jammu and Kashmir'], ['20', 'Jharkhand'], ['29', 'Karnataka'], ['32', 'Kerala'], ['31', 'Lakshadweep'], ['23', 'Madhya Pradesh'], ['27', 'Maharashtra'], ['14', 'Manipur'], ['17', 'Meghalaya'], ['15', 'Mizoram'], ['13', 'Nagaland'], ['21', 'Orissa'], ['0', 'Other Territory'], ['34', 'Puducherry'], ['3', 'Punjab'], ['8', 'Rajasthan'], ['11', 'Sikkim'], ['33', 'Tamil Nadu'], ['36', 'Telangana'], ['16', 'Tripura'], ['9', 'Uttar Pradesh'], ['5', 'Uttarakhand'], ['19', 'West Bengal']];
/**
 * Broker / Party Group / Collection Person / Sales Person Master and Company Godown: the old FrmBrokerMst, field by field
 * where it stood (702 px wide) and with the fields each menu showed (its Load code): mode
 *   party  — Party Group Master (Gradation, Credit Days / Limit, Collection Person, Lock Days; the Party Detail list)
 *   broker — Broker Master (Lock Days, Credit Days / Limit, Pan No)
 *   coll / sales — Collection Person / Sales Person Master;  godown — Company Godown (also no Rate, no Contact Person)
 */
const PERSON = (title, mode) => {
  const lab = { party: 'Party Group', broker: 'Broker Name', coll: 'Coll.Per.Name', godown: 'Godown Name', sales: 'Sales Name' }[mode];
  const grid = { party: 'Party Group', broker: 'Broker Name', coll: 'Collection Person', godown: 'Godown Name', sales: 'Sales Name' }[mode];
  const on = { party: ['grad', 'crd', 'crl', 'col', 'lock'], broker: ['crd', 'crl', 'lock', 'pan'] }[mode] || [];
  const has = (k) => on.includes(k);
  const f = [F('name', lab, { req: 1, at: [0, 497] }), F('shortName', 'Short Name', { at: [497, 205] }), F('address1', 'Address 1', { at: [0, 702] }), F('address2', 'Address 2', { at: [0, 702] }),
    F('phone', 'Phone No', { at: [0, 349] })].concat(mode === 'godown' ? [] : [F('rate', 'Rate', { type: 'num', at: [349, 353] })])
    .concat([F('email', 'Email Id', { at: [0, 349] })]).concat(has('lock') ? [F('x:Brk_LockDays', 'Lock Days', { type: 'num', at: [349, 184] })] : []).concat(has('crd') ? [F('creditDays', 'Credit Days', { type: 'num', at: [533, 169] })] : [])
    .concat([F('remark', 'Remark', { at: [0, 349] })]).concat(has('crl') ? [F('creditLimit', 'Credit Limit', { type: 'num', at: [349, 353] })] : [])
    .concat(has('col') ? [F('x:Brk_ColPerson', 'Collection Person', { type: 'sel', src: 'collectorCodes', at: [0, 349] })] : []).concat(mode === 'godown' ? [] : [F('x:Brk_ContactPerson', 'Contact Person', { at: [349, 353] })])
    .concat(has('pan') ? [F('pan', 'Pan No', { at: [0, 349] })] : []).concat([F('x:Brk_Pincode', 'Pincode', { at: [349, 353] }), F('x:Brk_Country', 'Country', { type: 'sel', src: 'countryLc', at: [0, 702] }),
      F('x:Brk_State', 'State', { type: 'sel', src: 'gstStates', at: [0, 362] }), F('city', 'City', { type: 'sel', src: 'cityNames', at: [362, 340] }),
      F('isBlocked', '', { type: 'chk', ph: 'Block All Party?', at: [0, 125] }), F('blockReason', 'Block Party Remark', { at: [125, 321] })])
    .concat(has('grad') ? [F('x:Brk_Gradation', 'Gradation', { type: 'sel', opts: ['', 'A', 'B', 'C', 'D'], at: [446, 126] })] : [])
    // Customer app: a party group is one owner and its number (or a firm's) opens all its firms; a bucket "group"
    // (DEALER PARTY, DIRECT …) is not one owner, so its firms sign in firm by firm
    .concat(mode === 'party' ? [F('x:App_NotGroup', '', { type: 'chk', ph: 'Not one owner (no group login in the app)', at: [0, 702] })] : [])
    .concat([F('x:Brk_PayMode', 'Pay. Mode', { type: 'sel', src: 'payModes', at: [572, 130] }), F('x:Brk_TotalLoom', 'Total Loom', { type: 'num', at: [0, 351] }), F('x:Brk_TotalConsum', 'Total Consum', { type: 'num', at: [351, 351] }),
      F('x:Brk_WhGroup', 'Whatsup Group', { at: [0, 702] }), F('x:Brk_AdharNo', 'Adhar Card No', { at: [0, 351] }), F('x:Brk_RefType', 'Ref. Type', { type: 'sel', opts: ['', 'PARTY', 'BROKER', 'WEAVERS', 'YEARS IN MARKET'], at: [351, 351] })]);
  // the Show Record grid: the designer's columns; Party Group Master sets its own order (its Load code)
  const cols = mode === 'party'
    ? [['name', grid], ['phone', 'Phone No'], ['creditDays', 'Credit Days', 'r'], ['creditLimit', 'Credit Limit', 'r'], ['x:Brk_LockDays', 'Lock Days', 'r'], ['address1', 'Address 1'], ['address2', 'Address 2'], ['email', 'Email Id'],
      ['rate', 'Brokrage Rate', 'r'], ['colName', 'Collection Person Name'], ['x:Brk_ContactPerson', 'Contact Person'], ['blocked', 'Block All Party?'], ['blockReason', 'Block Remarks'], ['remark', 'Remark'], ['x:Brk_Gradation', 'Gradation'], ['payMode', 'Payment Mode']]
    : [['name', grid], ['phone', 'Phone No'], ['address1', 'Address 1'], ['address2', 'Address 2'], ['remark', 'Remark'], ['rate', 'Brokrage Rate', 'r'], ['email', 'Email Id'], ['blockReason', 'Block Remarks'], ['x:Brk_Gradation', 'Gradation'], ['payMode', 'Payment Mode']];
  return { t: title, slug: null, person: 1, noun: lab, lw: 702, f, cols };
};
/** Area / City / State / Country Master: the old FrmCostCenter (Fmode AREA / CITY / STATE / COUNTRY), 695 px wide — the name
 *  (captioned with the menu name less "Master") and the Consume lookup captioned City Name / State Name / Country Name / Code;
 *  the grid shows Description only */
const PLACE = (title, kind, parent, plabel) => ({ t: title, slug: kind, lw: 695,
  f: [F('name', title.replace(' Master', ''), { req: 1, at: [0, 449] })].concat(parent ? [F('x:parentId', plabel, { type: 'sel', src: parent, num: 1, at: [0, 695] })] : [F('code', 'Code', { at: [0, 695] })]),
  cols: [['name', 'Description']] });
const SPECS = {
  // ---- Accounts Details
  brokers: { ...PERSON('Broker Master', 'broker'), slug: 'brokers' },
  'party-groups': { ...PERSON('Party Group Master', 'party'), slug: 'party-groups', kids: 1 },
  collectors: { ...PERSON('Collection Person Master', 'coll'), slug: 'collectors' },
  salesmen: { ...PERSON('Sales Person Master', 'sales'), slug: 'salesmen' },
  'company-godowns': { ...PERSON('Company Godown', 'godown'), slug: 'company-godowns' },
  // old FrmTDSMaster (707 px): TDS shows Ed. Cess; TCS shows From Date / To Date instead (its type change)
  tds: { t: 'TDS/TCS Master', slug: 'tds', lw: 707, f: [F('code', 'Code', { at: [0, 353] }), F('x:Tds_Type', 'TDS/TCS Type', { type: 'sel', opts: [['0', 'TDS'], ['1', 'TCS']], at: [353, 354] }),
      F('name', 'TDS Section', { req: 1, at: [0, 707] }), F('x:Tds_Desc', 'Description', { at: [0, 707] }), F('x:Tds_Per', 'TDS(%)', { type: 'num', req: 1, at: [0, 707] }), F('x:Tds_Surcharges', 'Surcharges(%)', { type: 'num', at: [0, 707] }),
      F('x:Tds_EdCess', 'Ed. Cess & S & H Cess', { type: 'num', at: [0, 707], when: (v) => String(v['x:Tds_Type'] || '0') !== '1' }),
      F('x:Tds_FrDt', 'From Date', { type: 'date', at: [0, 353], when: (v) => String(v['x:Tds_Type'] || '0') === '1' }), F('x:Tds_ToDt', 'To Date', { type: 'date', at: [353, 354], when: (v) => String(v['x:Tds_Type'] || '0') === '1' }),
      F('x:Tds_PopUpLimit', 'Popup Limit', { type: 'num', at: [0, 707] })],
    cols: [['code', 'Code'], ['name', 'Section'], ['tdsType', 'Type'], ['x:Tds_Desc', 'Description'], ['x:Tds_Per', 'Tds(%)', 'r'], ['x:Tds_Surcharges', 'Surcharges(%)', 'r'], ['x:Tds_EdCess', 'Cess', 'r']] },
  block: { t: 'Block Party', special: 'block', f: [F('partyId', 'Party', { type: 'lk', src: 'parties', noun: 'party' }), F('groupId', 'Party Group', { type: 'lk', src: 'partyGroups', noun: 'party group' }),
      F('type', 'Block Type', { type: 'sel', opts: ['PARTY', 'ITEM', 'BROKER', 'SALEPERSONE', 'COLLECTIONPERSON', 'ITEMCOMPANY', 'ITEMGROUP', 'DESIGN', 'DESIGNGROUP', 'LOT', 'GRADE', 'SHADE'] }),
      F('rmk', 'Remarks', { wide: 1 })],
    cols: [['name', 'Party Name'], ['partyGroup', 'Party Group'], ['rmk', 'Remark'], ['type', 'Block Type'], ['by', 'Blocked By'], ['at', 'Date And Time']], listTitle: 'List of Block Party' },
  opening: { t: 'Party Opening Balance', grid: 'opening' },
  // old FrmCostCenter Fmode Vehical: Vehical (the number), Driver Name (Desc_Pincode), Mobile No; the grid: Description
  vehicles: { t: 'Vehical Master', slug: 'vehicles', lw: 695, f: [F('number', 'Vehical', { req: 1, at: [0, 449] }), F('driverName', 'Driver Name', { at: [0, 335] }), F('driverMobile', 'Mobile No', { at: [0, 339] })],
    cols: [['number', 'Description']] },
  areas: PLACE('Area Master', 'areas', 'cities', 'City Name'),
  cities: PLACE('City Master', 'cities', 'states', 'State Name'),
  states: PLACE('State Master', 'states', 'countries', 'Country Name'),
  countries: PLACE('Country Master', 'countries', null),
  'partner-ratio': { t: 'Proprietor / Partner Ration Master', grid: 'ratio' },
  'item-opening': { t: 'Item Opening Balance', grid: 'items' },
  // ---- Item Details
  // old FrmValues Fmode IGroup (Godown Require ? on in the company settings), 887 px wide, and its grid
  'item-groups': { t: 'Item Group Master', slug: 'item-groups', lw: 887, f: [F('name', 'Item Group :', { req: 1, at: [0, 887] }), F('x:IG_MainGroup', 'Main Group', { type: 'sel', src: 'mainGroupCodes', at: [0, 887] }),
      F('unit', 'Unit', { type: 'sel', src: 'units', at: [0, 887] }), F('x:IG_VatTax', 'CGST (%)', { type: 'num', at: [0, 887] }), F('x:IG_AddTax', 'SGST (%)', { type: 'num', at: [0, 887] }), F('gstRate', 'IGST (%)', { type: 'num', at: [0, 887] }),
      F('hsn', 'Hsn Code', { at: [0, 887] }), F('x:IG_Per', 'Comm.Per', { type: 'num', at: [0, 887] }), F('x:IG_Prefix', 'Prefix', { at: [0, 443] }), F('x:IG_SalProfitPer', 'Sale Per(%) Profit', { type: 'num', at: [443, 444] }),
      F('x:IG_GodownRequire', '', { type: 'chk', ph: 'Godown Required ?', at: [0, 172] }), F('x:IG_DisQtyWise', '', { type: 'chk', ph: 'Qty Wise Discount ?', at: [172, 159] }), F('x:IG_ItemSelection', '', { type: 'chk', ph: 'Single Click Item Select ?', at: [331, 243] }),
      F('x:IG_InAndroidReq', '', { type: 'chk', ph: 'Display In Android', at: [574, 156] }), F('x:IG_IsIncludeTax', '', { type: 'chk', ph: 'Is Including Of Tax?', at: [0, 172] }), F('isService', '', { type: 'chk', ph: 'Is Service Group?', at: [172, 159] }),
      F('x:IG_CommiReq', '', { type: 'chk', ph: 'Commission Should Be Calculate On?', at: [331, 243] }), F('x:IG_SqFReadOnly', '', { type: 'chk', ph: 'SQFT Read Only Req?', at: [574, 313] })],
    cols: [['name', 'Item Group'], ['x:IG_VatTax', 'CGST (%)', 'r'], ['x:IG_AddTax', 'SGST (%)', 'r'], ['gstRate', 'IGST (%)', 'r'], ['hsn', 'Hsn Code'], ['x:IG_SalProfitPer', 'Sale Profit Per', 'r'], ['godownReq', 'Godown Require ?']] },
  // old FrmValues Fmode IMAINGRP: Item Main Group :, Item Group (ticked), Prefix; the grid: Main Group
  'item-main-groups': { t: 'Item Main Group Master', slug: 'item-main-groups', lw: 887, f: [F('name', 'Item Main Group :', { req: 1, at: [0, 887] }), F('x:Desc_GroupCodes', 'Item Group', { type: 'multi', src: 'itemGroups', at: [0, 887] }),
      F('x:Desc_Alias', 'Prefix', { at: [0, 443] })],
    cols: [['name', 'Main Group']] },
  // old FrmTaxMaster (677 px; Tax Code hidden): Tax Type, Hsn Name, Description, Tax Category, Hsn Gst Category, then Tax Details
  'tax-slabs': { t: 'TAX Master', slug: 'tax-slabs', rates: 1, lw: 677, f: [F('x:Tax_Type', 'Tax Type', { type: 'sel', opts: [['0', 'TAX SLAB'], ['1', 'HSN BASE TAX SLAB']], at: [0, 677] }),
      F('name', 'Hsn Name', { req: 1, at: [0, 677] }), F('x:Tax_Desc', 'Description', { type: 'sel', opts: ['', '05 GST SLAB', '12 GST SLAB', '18 GST SLAB', '28 GST SLAB'], at: [0, 677] }),
      F('x:Tax_Category', 'Tax Category', { type: 'sel', opts: [['0', 'Goods'], ['1', 'Services']], at: [0, 474] }), F('x:Tax_HsnGstType', 'Hsn Gst Category', { type: 'sel', opts: [['0', ''], ['1', 'Export Ocean Freight']], at: [474, 203] })],
    cols: [['code', 'Tax Code'], ['name', 'Hsn Name'], ['cat', 'Tax Category'], ['ttype', 'Tax Type'], ['rateNow', 'Current Rate']] },
  // old FrmValues Fmode Unit
  units: { t: 'Unit Master', slug: 'units', lw: 887, f: [F('name', 'Unit :', { req: 1, at: [0, 887] })], cols: [['name', 'Unit']] },
  // old FrmCostCenter Fmode Brand (trading): Brand, Alias, Address, Company Name, Segment, Cr Days, Commission, Brokrage(%), Mobile No, Web, E-Mail;
  // the grid: Brand, Cr Days, Commission, Brokrage(%)
  brands: { t: 'Brand Master', slug: 'brands', lw: 695, f: [F('name', 'Brand', { req: 1, at: [0, 449] }), F('x:Desc_Alias', 'Alias', { at: [449, 246] }), F('x:Desc_Address', 'Address :', { at: [0, 695] }),
      F('x:Desc_Pincode', 'Company Name', { at: [0, 335] }), F('x:Desc_Segment', 'Segment', { at: [339, 356] }), F('x:Desc_TotWstPerc', 'Cr Days :', { type: 'num', at: [0, 339] }), F('x:Desc_CoreWstPerc', 'Commission :', { type: 'num', at: [339, 356] }),
      F('x:Desc_SickPerSqFtKg', 'Brokrage(%)', { type: 'num', at: [0, 339] }), F('x:Desc_Mobile', 'Mobile No', { at: [0, 339] }), F('x:Desc_DriverMobNo', 'Web', { at: [339, 356] }), F('x:Desc_BankAddress', 'E-Mail', { at: [0, 339] })],
    cols: [['name', 'Brand'], ['x:Desc_TotWstPerc', 'Cr Days', 'r'], ['x:Desc_CoreWstPerc', 'Commission', 'r'], ['x:Desc_SickPerSqFtKg', 'Brokrage(%)', 'r']] },
  // ---- Branch Details
  // old FrmBranch (574 px): Code, Branch Name, Address, G.S.T. No, Contact No, CostCenter, Jurisdiction, Pin Code, Country, State (GST states),
  // City, Einvoice User Name / Password; the grid: BRANCH NAME
  branches: { t: 'Branch Master', slug: 'branches', lw: 574, f: [F('code', 'Code', { at: [0, 574] }), F('name', 'Branch Name', { req: 1, at: [0, 574] }), F('x:BRN_ADDR', 'Address', { type: 'area', at: [0, 574] }),
      F('x:BRN_GSTNO', 'G.S.T. No', { at: [0, 574] }), F('x:BRN_CONTACT', 'Contact No', { at: [0, 331] }), F('x:BRN_CostCenterCodes', 'CostCenter', { type: 'sel', src: 'costCenterCodesO', at: [331, 243] }),
      F('x:BRN_JURI', 'Jurisdiction', { at: [0, 574] }), F('x:BRN_PINCODE', 'Pin Code', { at: [0, 574] }), F('x:BRN_COUNTRY', 'Country', { type: 'sel', src: 'countryLc', at: [0, 574] }),
      F('x:BRN_STATE', 'State', { type: 'sel', src: 'gstStates', at: [0, 574] }), F('x:BRN_CITY', 'City', { type: 'sel', src: 'cityLc', at: [0, 574] }), F('x:Brn_EInvUName', 'Einvoice User Name', { at: [0, 574] }),
      F('x:Brn_EInvPassword', 'Einvoice Password', { type: 'pwd', at: [0, 447] })],
    cols: [['name', 'BRANCH NAME']] },
  // old FrmCostCenter Fmode CostCenter: Common Inventory?, Software Mode, Name, Alias, Main Cost Center Required?, Address, Pincode, Stock From Date,
  // Account No, Micr Code, IFSC Code, Account Type, Mobile No, Bank Name, Bank Address; the grid: Description, Consume, Alias
  'cost-centers': { t: 'Cost Center Master', slug: 'cost-centers', lw: 695, f: [F('x:Desc_CommonInv', '', { type: 'chk', ph: 'Common Inventory?', at: [0, 255] }), F('x:Desc_SoftMode', 'Software Mode', { at: [255, 244] }),
      F('name', 'Cost Center', { req: 1, at: [0, 449] }), F('x:Desc_Alias', 'Alias', { at: [449, 246] }), F('x:Desc_GroupCodes', 'Main Cost Center Required?', { type: 'sel', opts: ['', 'Yes', 'No'], at: [0, 695] }),
      F('x:Desc_Address', 'Address :', { at: [0, 695] }), F('x:Desc_Pincode', 'Pincode :', { at: [0, 335] }), F('x:Desc_StockFrDt', 'Stock From Date', { type: 'date', at: [335, 180] }),
      F('x:Desc_AccountNo', 'Account No', { at: [0, 339] }), F('x:Desc_MicrCode', 'Micr Code', { at: [339, 356] }), F('x:Desc_IFSCCode', 'IFSC Code', { at: [0, 339] }), F('x:Desc_AccountType', 'Account Type', { at: [339, 356] }),
      F('x:Desc_Mobile', 'Mobile No', { at: [0, 339] }), F('x:Desc_BankName', 'Bank Name', { at: [339, 356] }), F('x:Desc_BankAddress', 'Bank Address', { at: [0, 339] })],
    cols: [['name', 'Description'], ['x:Desc_GroupCodes', 'Consume'], ['x:Desc_Alias', 'Alias']] },
  books: { t: 'Book Master', slug: 'books', f: [F('name', 'Book Name', { req: 1 }), F('voucherType', 'Book Type', { type: 'sel', src: 'voucherTypes' }), F('prefix', 'Prefix', { req: 1 }), F('padding', 'Digits', { type: 'num' }),
      F('withFySuffix', 'Year Suffix', { type: 'chk', ph: 'Add /26-27' }), F('postingAccountId', 'Account', { type: 'sel', src: 'postingAccounts', num: 1 }), F('isDefault', 'Default', { type: 'chk', ph: 'Pre-select for this type' }), F('isActive', 'Active', { type: 'chk', ph: 'In use' })],
    cols: [['legacyCode', 'Book Code'], ['name', 'Book Name'], ['vt', 'Book Type'], ['series', 'Series'], ['dflt', 'Default'], ['act', 'Active']] },
  // ---- Inventory Master
  godowns: { t: 'GoDown Master', slug: 'godowns', f: [F('name', 'Name', { req: 1 }), F('address', 'Address', { type: 'area', wide: 1 }), F('city', 'City'), F('isDefault', 'Default', { type: 'chk', ph: 'Goods come here unless chosen' }), F('isActive', 'Active', { type: 'chk', ph: 'In use' })],
    cols: [['legacyCode', 'Code'], ['name', 'Godown'], ['city', 'City'], ['address', 'Address'], ['dflt', 'Default']] },
  merges: { t: 'Merge Master', slug: 'merges', f: [F('code', 'Code'), F('x:partyId', 'Party Name', { type: 'lk', src: 'parties', noun: 'party', num: 1 }), F('name', 'Merge No', { req: 1 }), F('x:itemId', 'Item Name', { type: 'sel', src: 'items', num: 1 }),
      F('x:brandId', 'Brand', { type: 'sel', src: 'brandList', num: 1 })], cols: [['code', 'Code'], ['party', 'Party'], ['name', 'Merge No'], ['item', 'Item'], ['brand', 'Brand']] },
  lots: { t: 'Lot Master', slug: 'lots', f: [F('legacyCode', 'Lot Code', { ro: 1 }), F('number', 'Lot No', { req: 1 }), F('itemId', 'Item Name', { type: 'sel', src: 'items', num: 1 }), F('brandId', 'Brand', { type: 'sel', src: 'brandList', num: 1 }),
      F('x:Shade_code', 'Shade'), F('x:Lot_DisplayName', 'Display Lot No'), F('x:Lot_Ftype', 'Lot Type', { type: 'sel', opts: ['', 'LOT', 'MERGE'] }), F('x:LOT_EntryNo', 'Entry No'), F('x:LOT_EntryDt', 'Entry Dt', { type: 'date' }),
      F('x:Lot_Remark', 'Remarks'), F('isActive', 'Active', { type: 'chk', ph: 'In use' })],
    cols: [['legacyCode', 'Lot Code'], ['number', 'Lot No'], ['item', 'Item Name'], ['brand', 'Brand'], ['x:Lot_DisplayName', 'Display Lot No'], ['x:Lot_Ftype', 'Lot Type'], ['act', 'Active']] },
  // old FrmCostCenter Fmode Twist (Form Setting 192 TPM off): the name only
  twists: { t: 'Twist Master', slug: 'twists', lw: 695, f: [F('name', 'Twist', { req: 1, at: [0, 449] })], cols: [['name', 'Description']] },
  // old FrmCostCenter Fmode Grade: the name and Map CostCenter
  grades: { t: 'Grade Master', slug: 'grades', lw: 695, f: [F('name', 'Grade', { req: 1, at: [0, 449] }), F('x:Desc_MapCostCenter', 'Map CostCenter', { type: 'multi', src: 'costCenterCodes', at: [0, 695] })],
    cols: [['name', 'Description']] },
  designs: { t: 'Design Master', slug: 'designs', f: [F('name', 'Name', { req: 1 }), F('x:itemId', 'Item Name', { type: 'sel', src: 'items', num: 1 }), F('x:Desc_Mobile', 'No Of Lace'), F('x:Desc_SaleRate', 'Rate', { type: 'num' }), F('x:Desc_BankAddress', 'Remarks', { wide: 1 })],
    cols: [['legacyCode', 'CODE'], ['name', 'Design'], ['item', 'Item'], ['x:Desc_SaleRate', 'Rate', 'r'], ['x:Desc_BankAddress', 'Remarks']] },
  'item-rates': { t: 'Item+Brand+Grade Wise Rate Master', slug: 'item-rates', composite: 1, f: [F('x:itemId', 'Item Name', { type: 'sel', src: 'items', num: 1, req: 1 }), F('x:brandId', 'Brand', { type: 'sel', src: 'brandList', num: 1 }),
      F('x:grade', 'Grade', { type: 'sel', src: 'gradeNames' }), F('x:rate', 'Rate', { type: 'num', req: 1 }), F('x:date', 'From Date', { type: 'date' })],
    cols: [['item', 'Item Name'], ['brand', 'Brand'], ['x:grade', 'Grade'], ['x:rate', 'Rate', 'r'], ['x:date', 'From Date', 'd']] },
  // old FrmValues Fmode NARRATION: the narration only
  narrations: { t: 'Narration Master', slug: 'narrations', lw: 887, f: [F('name', 'Narrattion', { req: 1, at: [0, 887] })], cols: [['name', 'Narration']] },
  // old Bank Master (DescriptionMst BANK): the party's bank on a bank receipt
  'bank-names': { t: 'Bank Master', slug: 'bank-names', f: [F('name', 'Bank Name', { req: 1, wide: 1 })], cols: [['legacyCode', 'Code'], ['name', 'Bank Name']] }
};
const VT = ['SALES_ORDER', 'PURCHASE_ORDER', 'DISPATCH_SCHEDULE', 'SALE_BILL', 'PURCHASE_BILL', 'SALE_RETURN', 'PURCHASE_RETURN', 'GENERAL_SALE', 'GENERAL_PURCHASE', 'RECEIPT', 'PAYMENT', 'CONTRA', 'JOURNAL', 'DEBIT_NOTE', 'CREDIT_NOTE', 'STOCK_TRANSFER', 'OPENING_STOCK'];
const lab = (s) => s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, ' ');
const PAGE = 400;
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { key: '', v: {}, id: null, rows: null, q: '', note: '', err: false, busy: false, cur: null, kids: null, rates: [], lim: PAGE, chg: {}, grp: '' }; }
  api() { return typeof window !== 'undefined' && window.YF_API && window.YF_API.session ? window.YF_API : null; }
  sfx() { return (this.props.theme ?? 'dark') === 'light' ? 'Light' : ''; }
  go(h) { try { const a = document.createElement('a'); a.href = h; a.style.display = 'none'; document.body.appendChild(a); a.click(); a.remove(); } catch (e) {} }
  spec() { return SPECS[this.state.key] || null; }
  componentDidMount() {
    this.onHash = () => this.openKey();
    this.onKeys = (e) => this.globalKey(e);
    try { window.addEventListener('hashchange', this.onHash); window.addEventListener('keydown', this.onKeys); } catch (e) {}
    this.openKey();
  }
  componentWillUnmount() { try { window.removeEventListener('hashchange', this.onHash); window.removeEventListener('keydown', this.onKeys); } catch (e) {} }
  openKey() {
    let key = ''; try { key = decodeURIComponent(String(window.location.hash || '').replace(/^#/, '')); } catch (e) {}
    if (key === this.state.key && this.state.rows) return;
    this.setState({ key, v: this.blank(SPECS[key]), id: null, rows: null, q: '', note: '', err: false, cur: null, kids: null, rates: [], lim: PAGE, chg: {}, grp: '' }, () => this.load());
  }
  blank(sp) {
    const v = {};
    if (!sp || !sp.f) return v;
    sp.f.forEach((x) => { v[x.k] = x.type === 'chk' ? (x.k === 'isActive' ? true : false) : x.type === 'sel' && x.opts ? (Array.isArray(x.opts[0]) ? x.opts[0][0] : x.opts[0]) : ''; });
    if (sp.slug === 'books') { v.voucherType = 'SALE_BILL'; v.padding = '5'; v.withFySuffix = true; }
    return v;
  }
  async load() {
    const api = this.api(); const sp = this.spec(); if (!api || !sp) return;
    try {
      if (!this.state.lk) { const lk = await api.lookups(); this.setState({ lk }); }
      let rows;
      if (sp.grid === 'opening') {
        if (!this.state.accGroups) { const g = await api.get('/masters/groups', { pageSize: 1000 }); this.setState({ accGroups: g.data }); }
        const r = await api.get('/opening-master', this.state.grp ? { groupId: this.state.grp } : {}); rows = r.rows;
      }
      else if (sp.grid === 'ratio') { const r = await api.get('/partner-ratios'); rows = r.rows; }
      else if (sp.grid === 'items') { const r = await api.get('/item-opening-master'); rows = r.rows; }
      else if (sp.special === 'block') {
        const [a, g] = await Promise.all([api.get('/masters/accounts', { status: 'BLOCKED', pageSize: 100000 }), api.get('/masters/party-groups', { blocked: '1', pageSize: 100000 })]);
        rows = a.data.map((r) => ({ ...r, _t: 'party' })).concat(g.data.map((r) => ({ ...r, _t: 'group' })));
      } else {
        const r = await api.get('/masters/' + sp.slug, { pageSize: 100000 });
        rows = r.data;
        // the Item Main Group form ticks item groups
        if (sp.slug === 'item-main-groups' && !this.state.itemGroups) { const ig = await api.get('/masters/item-groups', { pageSize: 1000 }); this.setState({ itemGroups: ig.data }); }
      }
      this.setState({ rows, chg: {} });
    } catch (e) { this.setState({ rows: [], note: api.message(e), err: true }); }
  }

  /* ---------------------------------------------------------------- option lists (from the lookups) */
  lists() {
    const lk = this.state.lk || {}; if (this._ls && this._ls.lk === lk && this._ls.ig === this.state.itemGroups) return this._ls.v;
    const o = (arr, v, l) => [{ v: '', l: '' }].concat((arr || []).map((x) => ({ v: String(v(x)), l: l(x) })));
    const names = (arr) => o(arr, (x) => x.name, (x) => x.name);
    const ig = this.state.itemGroups || [];
    const v = {
      cities: o(lk.cities, (x) => x.id, (x) => x.name), states: o(lk.states, (x) => x.id, (x) => x.name), countries: o(lk.countries, (x) => x.id, (x) => x.name),
      cityNames: names(lk.cities), stateNames: names(lk.states), countryNames: names(lk.countries), units: o(lk.units, (x) => x, (x) => x),
      gradeNames: names(lk.grades), transporters: o(lk.transporters, (x) => x.id, (x) => x.name), mills: o(lk.suppliers, (x) => x.id, (x) => x.name),
      items: o(lk.items, (x) => x.id, (x) => x.name + (x.code ? ' (' + x.code + ')' : '')), brandList: o(lk.brands, (x) => x.id, (x) => x.name),
      collectors: names(lk.collectionPersons), costCenters: names(lk.costCenters), voucherTypes: VT.map((x) => ({ v: x, l: lab(x) })),
      postingAccounts: o((lk.ledgers || []).filter((a) => ['SALES', 'PURCHASE', 'INCOME', 'EXPENSE', 'BANK', 'CASH'].includes(a.kind)), (x) => x.id, (x) => x.name),
      itemGroups: ig.map((x) => ({ v: String(x.legacyCode || x.id), l: x.name })),
      parties: lk.ledgers || [], partyGroups: lk.partyGroups || [],
      // the old codes as the old forms keep them
      cityLc: o(lk.cities, (x) => x.lc || x.id, (x) => x.name), countryLc: o(lk.countries, (x) => x.lc || x.id, (x) => x.name), gstStates: GSTS.map(([v, l]) => ({ v, l })),
      mainGroupCodes: o(lk.itemMainGroups, (x) => x.lc || x.id, (x) => x.name),
      costCenterCodesO: o(lk.costCenters, (x) => x.legacyCode || x.id, (x) => x.name),
      costCenterCodes: (lk.costCenters || []).map((x) => ({ v: String(x.legacyCode || x.id), l: x.name })),
      payModes: o(lk.chequeModes, (x) => x.code, (x) => x.name), collectorCodes: o(lk.collectionPersons, (x) => x.code || x.id, (x) => x.name)
    };
    v.at = new Map((lk.ledgers || []).map((a) => [a.id, a]));
    v.itemAt = new Map((lk.items || []).map((a) => [a.id, a]));
    v.brandAt = new Map((lk.brands || []).map((a) => [a.id, a]));
    v.trAt = new Map((lk.transporters || []).map((a) => [a.id, a]));
    v.placeAt = new Map([...(lk.cities || []), ...(lk.states || []), ...(lk.countries || [])].map((a) => [a.id, a]));
    v.groupAt = new Map((lk.partyGroups || []).map((a) => [a.id, a]));
    v.brokerAt = new Map((lk.brokers || []).map((a) => [a.id, a.name]));
    v.colByCode = new Map((lk.collectionPersons || []).map((a) => [String(a.code || a.id), a.name]));
    v.payByCode = new Map((lk.chequeModes || []).map((a) => [String(a.code), a.name]));
    v.igAt = new Map(ig.map((x) => [String(x.legacyCode || x.id), x.name]));
    this._ls = { lk, ig: this.state.itemGroups, v }; return v;
  }

  /* ---------------------------------------------------------------- the form */
  setV(patch) { this.setState({ v: { ...this.state.v, ...patch }, note: this.state.err ? '' : this.state.note, err: false }); }
  fromRow(r) {
    const sp = this.spec(); const v = this.blank(sp); const x = r.extra || {};
    sp.f.forEach((f) => {
      if (f.k.indexOf('x:') === 0) { const val = x[f.k.slice(2)]; v[f.k] = f.type === 'chk' ? ['1', 'true', 'True', true, 1].includes(val) : f.type === 'date' ? this.dmy(val) : val === null || val === undefined ? '' : String(val); }
      else { const val = r[f.k]; v[f.k] = f.type === 'chk' ? !!val : val === null || val === undefined ? '' : String(val); }
    });
    return v;
  }
  dmy(s) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? m[3] + '-' + m[2] + '-' + m[1] : String(s || ''); }
  iso(s) { const m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(String(s || '').trim()); return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : ''; }
  pick(r) {
    const sp = this.spec(); if (!sp || sp.grid) return;
    if (sp.special === 'block') {
      const party = r._t === 'party'; const x = r.extra || {};
      this.setState({ id: r.id, cur: r._t + r.id, v: { partyId: party ? String(r.id) : '', groupId: party ? (r.partyGroupId ? String(r.partyGroupId) : '') : String(r.id), type: x.Blok_Type || 'PARTY', rmk: party ? x.Blok_Rmk || '' : r.blockReason || '', _t: r._t }, note: '', err: false });
      return;
    }
    const v = this.fromRow(r);
    this.setState({ id: r.id, cur: r.id, v, rates: Array.isArray((r.extra || {}).rates) ? (r.extra.rates || []).map((x) => ({ cgst: x.cgst ?? '', sgst: x.sgst ?? '', igst: x.igst ?? '', cess: x.cess ?? '', date: this.dmy(x.date) })) : [], note: '', err: false, kids: null });
    if (sp.kids) this.loadKids(r.id);
    setTimeout(() => { const el = document.querySelector('.frm input:not([readonly]), .frm select, .frm textarea'); if (el) el.focus(); }, 40);
  }
  async loadKids(gid) {
    const api = this.api(); if (!api) return;
    this.setState({ kids: { loading: true, rows: [] } });
    try { const r = await api.get('/masters/accounts', { partyGroupId: gid, pageSize: 5000 }); if (this.state.id === gid) this.setState({ kids: { rows: r.data } }); } catch (e) { this.setState({ kids: { rows: [], err: api.message(e) } }); }
  }
  newRec() { const sp = this.spec(); this.setState({ id: null, cur: null, v: this.blank(sp), rates: [], kids: null, note: '', err: false }); setTimeout(() => { const el = document.querySelector('.frm input:not([readonly]), .frm select, .frm textarea'); if (el) el.focus(); }, 40); }
  fail(m) { this.setState({ note: m, err: true }); return null; }
  body() {
    const sp = this.spec(); const v = this.state.v; const L = this.lists();
    const b = {}; const ex = {};
    for (const f of sp.f) {
      let val = v[f.k];
      if (f.ro) continue;
      if (f.req && (val === '' || val === null || val === undefined)) return this.fail('Please Enter ' + f.l);
      if (f.type === 'num') { if (val !== '' && val !== null && isNaN(Number(String(val).replace(/,/g, '')))) return this.fail(f.l + ' must be a number'); val = val === '' ? null : Number(String(val).replace(/,/g, '')); }
      if (f.type === 'date') { if (val && !this.iso(val)) return this.fail(f.l + ' must be dd-mm-yyyy'); val = val ? this.iso(val) : ''; }
      if (f.num && val !== '' && val !== null) val = Number(val);
      if (f.k.indexOf('x:') === 0) { const k = f.k.slice(2); ex[k] = f.type === 'chk' ? (val ? '1' : '0') : val === null || val === undefined ? '' : f.num ? val : String(val); }
      else b[f.k] = f.type === 'chk' ? !!val : val === '' ? null : val;
    }
    if (sp.composite) {
      // Item + Brand + Grade wise rate: the row's name says what it is
      const it = L.itemAt.get(Number(v['x:itemId'])); const br = L.brandAt.get(Number(v['x:brandId']));
      b.name = [it ? it.name : '', br ? br.name : '', v['x:grade'] || ''].filter(Boolean).join(' / ');
    }
    if (sp.rates) {
      const rs = [];
      for (const r of this.state.rates) {
        if (!String(r.cgst) && !String(r.sgst) && !String(r.igst) && !r.date) continue;
        if (r.date && !this.iso(r.date)) return this.fail('Applicable Date must be dd-mm-yyyy');
        rs.push({ cgst: String(r.cgst || 0), sgst: String(r.sgst || 0), igst: String(r.igst || 0), cess: String(r.cess || 0), date: this.iso(r.date) });
      }
      ex.rates = rs;
    }
    if (sp.person) { const keep = {}; Object.keys(ex).forEach((k) => { keep[k] = String(ex[k] ?? ''); }); if (Object.keys(keep).length) b.extra = keep; }
    else if (Object.keys(ex).length) b.extra = ex;
    if (sp.slug === 'books') { b.padding = Number(b.padding) || 5; b.prefix = b.prefix || ''; }
    if (['brands', 'godowns', 'cost-centers', 'item-groups', 'lots'].includes(sp.slug) && b.extra) { const keep = {}; Object.keys(b.extra).forEach((k) => { keep[k] = String(b.extra[k] ?? ''); }); b.extra = keep; }
    if (sp.slug === 'item-groups') { b.isService = !!b.isService; }
    return b;
  }
  async save() {
    const api = this.api(); const sp = this.spec(); if (!api || !sp || this.state.busy) return;
    if (sp.grid) return this.saveGrid();
    if (sp.special === 'block') return this.saveBlock();
    const body = this.body(); if (!body) return;
    const id = this.state.id;
    this.setState({ busy: true, note: 'Saving…', err: false });
    try {
      const r = id ? await api.patch('/masters/' + sp.slug + '/' + id, body) : await api.post('/masters/' + sp.slug, body);
      api.invalidate();
      await this.load();
      this.setState({ busy: false, note: (id ? '✓ Updated ' : '✓ Saved ') + (r.name || r.number || ''), err: false, id: null, cur: null, v: this.blank(sp), rates: [], kids: null });
      setTimeout(() => { const el = document.querySelector('.frm input:not([readonly]), .frm select, .frm textarea'); if (el) el.focus(); }, 40);
    } catch (e) { this.setState({ busy: false, note: api.message(e), err: true }); }
  }
  async remove() {
    const api = this.api(); const sp = this.spec(); const id = this.state.id; if (!api || !sp || !id) return;
    if (sp.special === 'block') return this.unblock();
    if (!window.confirm('Are You Sure Want To Delete This Record?')) return;
    this.setState({ busy: true });
    try { await api.del('/masters/' + sp.slug + '/' + id); api.invalidate(); await this.load(); this.setState({ busy: false, note: '✓ Deleted', err: false, id: null, cur: null, v: this.blank(sp), rates: [], kids: null }); }
    catch (e) { this.setState({ busy: false, note: api.message(e), err: true }); }
  }
  cancel() {
    const sp = this.spec(); if (!sp) return;
    if (sp.grid) { this.setState({ chg: {}, note: 'Changes cancelled', err: false }); return; }
    this.setState({ id: null, cur: null, v: this.blank(sp), rates: [], kids: null, note: 'Cleared', err: false });
  }

  /* ---------------------------------------------------------------- Block Party */
  async saveBlock() {
    const api = this.api(); const v = this.state.v; const who = (api.user && (api.user.name || api.user.email)) || '';
    if (!v.partyId && !v.groupId) return this.fail('Please Select Party Or Party Group');
    this.setState({ busy: true, note: 'Saving…', err: false });
    const now = new Date(); const z = (n) => String(n).padStart(2, '0');
    const at = now.getFullYear() + '-' + z(now.getMonth() + 1) + '-' + z(now.getDate()) + ' ' + z(now.getHours()) + ':' + z(now.getMinutes());
    try {
      if (v.partyId) await api.patch('/masters/accounts/' + v.partyId, { status: 'BLOCKED', extra: { Blok_Rmk: v.rmk || '', Blok_Type: v.type || 'PARTY', Blok_Uname: who, Blok_UDatetime: at } });
      else await api.patch('/masters/party-groups/' + v.groupId, { isBlocked: true, blockReason: v.rmk || null });
      api.invalidate(); await this.load();
      this.setState({ busy: false, note: '✓ Blocked', err: false, id: null, cur: null, v: this.blank(this.spec()) });
    } catch (e) { this.setState({ busy: false, note: api.message(e), err: true }); }
  }
  async unblock() {
    const api = this.api(); const v = this.state.v;
    if (!window.confirm('Unblock this ' + (v._t === 'group' ? 'party group' : 'party') + '?')) return;
    this.setState({ busy: true });
    try {
      if (v._t === 'group') await api.patch('/masters/party-groups/' + this.state.id, { isBlocked: false, blockReason: null });
      else await api.patch('/masters/accounts/' + this.state.id, { status: 'ACTIVE', extra: { Blok_Rmk: '', Blok_Type: '', Blok_Uname: '', Blok_UDatetime: '' } });
      api.invalidate(); await this.load();
      this.setState({ busy: false, note: '✓ Unblocked', err: false, id: null, cur: null, v: this.blank(this.spec()) });
    } catch (e) { this.setState({ busy: false, note: api.message(e), err: true }); }
  }

  /* ---------------------------------------------------------------- the grids: Opening Master, Partner Ratio */
  async saveGrid() {
    const api = this.api(); const sp = this.spec(); const chg = this.state.chg; const ids = Object.keys(chg);
    this.setState({ busy: true, note: 'Saving…', err: false });
    try {
      if (sp.grid === 'opening') {
        if (!ids.length) { this.setState({ busy: false, note: 'Nothing changed' }); return; }
        for (const id of ids) {
          const r = this.state.rows.find((x) => String(x.id) === id); const c = chg[id];
          const amt = Number(String(c.amount ?? r.amount).replace(/,/g, ''));
          if (isNaN(amt) || amt < 0) throw new Error('Opening Bal. of ' + r.name + ' must be a number');
          await api.put('/opening-master/' + id, { amount: amt, drcr: c.drcr ?? r.drcr });
        }
      } else if (sp.grid === 'items') {
        if (!ids.length) { this.setState({ busy: false, note: 'Nothing changed' }); return; }
        const rows = ids.map((id) => { const r = this.state.rows.find((x) => String(x.id) === id); const c = chg[id];
          const n = (v) => Number(String(v ?? '').replace(/,/g, ''));
          const qty = n(c.qty ?? r.qty), rate = n(c.rate ?? r.rate);
          if (isNaN(qty) || qty < 0 || isNaN(rate) || rate < 0) throw new Error(r.name + ': opening and rate must be numbers');
          const g = c.godownId ?? (r.godownId ? String(r.godownId) : '');
          return { id: r.id, qty, rate, godownId: g ? Number(g) : null }; });
        await api.put('/item-opening-master', { rows });
      } else {
        const rows = this.state.rows.map((r) => ({ id: r.id, ratio: Number(String((chg[r.id] || {}).ratio ?? r.ratio).replace(/,/g, '')) || 0 }));
        await api.put('/partner-ratios', { rows });
      }
      api.invalidate(); await this.load();
      this.setState({ busy: false, note: '✓ Saved' + (sp.grid === 'opening' ? ' ' + ids.length + ' opening balance' + (ids.length === 1 ? '' : 's') : ''), err: false });
    } catch (e) { this.setState({ busy: false, note: api.message ? api.message(e) : String(e.message || e), err: true }); }
  }
  setChg(id, patch) { const chg = { ...this.state.chg }; chg[id] = { ...(chg[id] || {}), ...patch }; this.setState({ chg }); }

  globalKey(e) {
    if (this.state.ud) return; // the Upload Document window handles its own keys
    if (e.key === 'F2') { e.preventDefault(); this.save(); return; }
    if (e.key === 'Escape') { if (document.querySelector('.lkp, .dfp')) return; e.preventDefault(); if (this.state.id || Object.keys(this.state.chg).length) this.cancel(); else this.go('Masters' + this.sfx() + '.dc.html'); }
  }

  /* ---------------------------------------------------------------- rendering */
  renderVals() { const v = this.renderVals0(); const st = this.state || {}; v.bootCls = this.api() && !st.rows && !st.err && this.spec() ? 'booting' : ''; return v; }
  renderVals0() {
    const st = this.state; const theme = this.props.theme ?? 'dark'; const sfx = this.sfx(); const sp = this.spec(); const L = this.lists();
    const inr = (x, d) => { const n = Number(x) || 0; const s = Math.abs(n).toFixed(d); let [i, fr] = s.split('.'); let l3 = i.slice(-3), rest = i.slice(0, -3); if (rest) l3 = ',' + l3; rest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ','); return (n < 0 ? '-' : '') + rest + l3 + (fr ? '.' + fr : ''); };
    const base = { frmCls: sp && sp.lw ? 'frm lay' : 'frm', frmSt: '', theme, hubHref: 'Masters' + sfx + '.dc.html', note: st.note, noteCls: st.err ? 'tag t-red' : 'muted', busy: !!st.busy, saveLabel: st.busy ? 'Saving…' : 'Save', q: st.q,
      onQ: (e) => this.setState({ q: e.target.value, lim: PAGE }), save: () => this.save(), remove: () => this.remove(), cancel: () => this.cancel(), newRec: () => this.newRec() };
    if (!sp) return { ...base, title: 'Master', unknown: true, hasForm: false, isGrid: false, hasList: false, fields: [], cols: [], rows: [], rates: { show: false }, kids: { show: false }, foot: { show: false }, grid: {} };

    // the form
    // a field the old form showed only for some values (e.g. TCS dates) has when: (values) => shown
    const fields = (sp.f || []).filter((f) => !f.when || f.when(st.v || {})).map((f, i) => {
      const id = 'm-' + i; const v = st.v[f.k];
      const t = f.type || 'text';
      let opts = [];
      if (t === 'sel') opts = f.opts ? f.opts.map((o) => (Array.isArray(o) ? { v: o[0], l: o[1] } : { v: o, l: o })) : L[f.src] || [];
      // a value the list does not have (an old record) still shows as it is
      if (t === 'sel' && v !== '' && v !== null && v !== undefined && !opts.some((o) => String(o.v) === String(v))) opts = opts.concat([{ v: String(v), l: String(v) }]);
      // a field placed as on the old form: at: [x, width] in the old form's pixels (sp.lw wide)
      const st0 = sp.lw && f.at ? 'grid-column: ' + (Math.round(f.at[0] / sp.lw * 24) + 1) + ' / span ' + Math.max(2, Math.round(f.at[1] / sp.lw * 24)) + ';' : '';
      const x = { id, l: f.l, req: !!f.req, st: st0, cls: 'oc' + (!sp.lw && (f.wide || t === 'area' || t === 'multi') ? ' wide' : '') + (t === 'area' || t === 'multi' ? ' top' : '') + (sp.lw && !f.l ? ' nolab' : ''), isText: ['text', 'num', 'date', 'pwd'].includes(t), tp: t === 'pwd' ? 'password' : 'text', isArea: t === 'area', isSel: t === 'sel', isChk: t === 'chk', isLk: t === 'lk', isMulti: t === 'multi',
        v: v === null || v === undefined ? '' : v, ph: f.ph || (t === 'date' ? 'dd-mm-yyyy' : ''), ic: 'fi' + (t === 'num' ? ' r' : ''), im: t === 'num' ? 'decimal' : 'text', ro: !!f.ro, opts,
        on: (e) => this.setV({ [f.k]: t === 'chk' ? !!e.target.checked : e.target.value }), on2: !!v };
      if (t === 'lk') {
        const big = f.src === 'parties';
        x.rows = big ? L.parties : L.partyGroups; x.noun = f.noun || 'record';
        x.lcols = big ? (this.api() ? this.api().partyCols('default') : [{ k: 'name', l: 'Name', w: 260 }]) : [{ k: 'name', l: 'Party Group', w: 260 }, { k: 'code', l: 'Code', w: 100 }];
        x.v = v ? Number(v) : null; x.pick = (r) => this.setV({ [f.k]: r ? String(r.id) : '' });
      }
      if (t === 'multi') {
        const sel = new Set(String(v || '').split(',').map((s) => s.trim()).filter(Boolean));
        x.opts = (L[f.src] || []).map((o) => ({ l: o.l, on: sel.has(o.v), tog: () => { const s2 = new Set(sel); if (s2.has(o.v)) s2.delete(o.v); else s2.add(o.v); this.setV({ [f.k]: [...s2].join(',') }); } }));
      }
      return x;
    });
    const rates = { show: !!sp.rates, add: () => this.setState({ rates: st.rates.concat([{ cgst: '', sgst: '', igst: '', cess: '', date: '' }]) }),
      rows: st.rates.map((r, i) => { const on = (k) => (e) => { const rs = st.rates.slice(); rs[i] = { ...rs[i], [k]: e.target.value }; this.setState({ rates: rs }); };
        return { ...r, onCgst: on('cgst'), onSgst: on('sgst'), onIgst: on('igst'), onCess: on('cess'), onDate: on('date'), del: () => { const rs = st.rates.slice(); rs.splice(i, 1); this.setState({ rates: rs }); } }; }) };
    let kids = { show: false };
    if (sp.kids && st.id) {
      const k = st.kids || { rows: [] };
      kids = { show: true, title: 'Party Detail', sub: k.loading ? 'Loading…' : k.err ? k.err : (k.rows || []).length + ' parties', cols: [{ l: 'Party Name' }, { l: 'Cr Days', a: 'r' }, { l: 'Cr Limit', a: 'r' }, { l: 'GST No' }, { l: 'Address' }, { l: 'Broker' }, { l: 'Phone' }],
        rows: (k.rows || []).map((a) => [{ v: a.name }, { v: String(a.creditDays ?? ''), a: 'r' }, { v: a.creditLimit ? inr(a.creditLimit, 0) : '', a: 'r' }, { v: a.gstin || '' }, { v: a.address1 || '' }, { v: (L.brokerAt && L.brokerAt.get(a.brokerId)) || '' }, { v: a.mobile || '' }]) };
    }

    // the list (Show Record) — or the grid of the grid masters
    let rows0 = st.rows || [];
    const qq = String(st.q || '').trim().toLowerCase();
    const cellOf = (r, k) => {
      const x = r.extra || {};
      if (k.indexOf('x:') === 0) { const val = x[k.slice(2)]; return val === null || val === undefined ? '' : String(val); }
      switch (k) {
        case 'parent': { const p = L.placeAt.get(Number(x.parentId)); return p ? p.name : ''; }
        case 'transporter': { const t = L.trAt.get(r.transporterId); return t ? t.name : ''; }
        case 'mill': { const a = L.at.get(r.millAccountId); return a ? a.name : ''; }
        case 'item': { const it = L.itemAt.get(Number(r.itemId ?? x.itemId)); return it ? it.name : ''; }
        case 'brand': { const b = L.brandAt.get(Number(r.brandId ?? x.brandId)); return b ? b.name : ''; }
        case 'party': { const a = L.at.get(Number(x.partyId)); return a ? a.name : ''; }
        case 'groups': return String(x.Desc_GroupCodes || '').split(',').map((c) => L.igAt.get(c.trim())).filter(Boolean).join(', ');
        case 'tdsType': return String(x.Tds_Type) === '1' ? 'TCS' : 'TDS';
        case 'cat': return String(x.Tax_Category) === '1' ? 'Services' : 'Goods';
        case 'ttype': return String(x.Tax_Type) === '1' ? 'HSN BASE TAX SLAB' : 'TAX SLAB';
        case 'rateNow': { const rs = Array.isArray(x.rates) ? x.rates : []; const last = rs[rs.length - 1]; return last ? 'IGST ' + last.igst + '% · CGST ' + last.cgst + '% · SGST ' + last.sgst + '%' : ''; }
        case 'blocked': return r.isBlocked ? 'Blocked' : '';
        case 'godownReq': return ['1', 'true', 'True', 1, true].includes(x.IG_GodownRequire) ? 'True' : 'False';
        case 'colName': return L.colByCode.get(String(x.Brk_ColPerson || '')) || '';
        case 'payMode': return L.payByCode.get(String(x.Brk_PayMode || '')) || '';
        case 'act': return r.isActive === false ? 'No' : 'Yes';
        case 'dflt': return r.isDefault ? 'Yes' : '';
        case 'vt': return r.voucherType ? lab(r.voucherType) : '';
        case 'series': return (r.prefix || '') + '0'.repeat(Math.max(0, (r.padding || 1) - 1)) + '1' + (r.withFySuffix ? '/yy-yy' : '');
        case 'creditLimit': return r.creditLimit ? inr(r.creditLimit, 0) : '';
        default: { const val = r[k]; return val === null || val === undefined ? '' : String(val); }
      }
    };
    let cols = [], rows = [], foot = { show: false }, grid = {};
    if (sp.grid === 'opening') {
      grid = { hasGroup: true, group: st.grp, groups: [{ v: '', l: 'All groups' }].concat((st.accGroups || []).map((g) => ({ v: String(g.id), l: g.name }))),
        onGroup: (e) => this.setState({ grp: e.target.value, rows: null }, () => this.load()) };
      cols = [{ l: 'Party Name' }, { l: 'Gst No' }, { l: 'Party Group' }, { l: 'Group' }, { l: 'Opening Bal.', a: 'r' }, { l: 'DB / CR' }, { l: 'Op. Date' }, { l: 'Cr.Days', a: 'r' }, { l: 'Cr. Limit', a: 'r' }];
      if (qq) rows0 = rows0.filter((r) => [r.name, r.gstin, r.partyGroup, r.code].join(' ').toLowerCase().includes(qq));
      let dr = 0, cr = 0;
      rows0.forEach((r) => { const c = st.chg[r.id] || {}; const a = Number(String(c.amount ?? r.amount).replace(/,/g, '')) || 0; if ((c.drcr ?? r.drcr) === 'CR') cr += a; else dr += a; });
      rows = rows0.slice(0, st.lim).map((r) => { const c = st.chg[r.id] || {};
        return { cls: st.chg[r.id] ? 'chg' : '', on: () => {}, cells: [{ ro: true, v: r.name }, { ro: true, v: r.gstin || '' }, { ro: true, v: r.partyGroup || '' }, { ro: true, v: r.groupName || '' },
          { ed: true, isIn: true, l: 'Opening Bal.', a: 'r', v: c.amount ?? (r.amount ? r.amount.toFixed(2) : ''), on: (e) => this.setChg(r.id, { amount: e.target.value }) },
          { ed: true, isSel: true, l: 'DB / CR', v: c.drcr ?? r.drcr, on: (e) => this.setChg(r.id, { drcr: e.target.value }) },
          { ro: true, v: this.dmy(r.date) }, { ro: true, a: 'r', v: String(r.creditDays || '') }, { ro: true, a: 'r', v: r.creditLimit ? inr(r.creditLimit, 0) : '' }] }; });
      foot = { show: true, cells: [{ v: 'Total' }, { v: '' }, { v: '' }, { v: '' }, { v: inr(Math.abs(dr - cr), 2), a: 'r' }, { v: dr >= cr ? 'DR' : 'CR' }, { v: 'Dr ' + inr(dr, 2) + ' · Cr ' + inr(cr, 2) }, { v: '' }, { v: '' }] };
    } else if (sp.grid === 'items') {
      const lk = st.lk || {}; const gd = [{ v: '', l: '' }].concat((lk.godowns || []).map((g) => ({ v: String(g.id), l: g.name })));
      cols = [{ l: 'Item Id' }, { l: 'Item Name' }, { l: 'Unit' }, { l: 'Opening Bal.', a: 'r' }, { l: 'Rate', a: 'r' }, { l: 'Amount', a: 'r' }, { l: 'Godown' }];
      if (qq) rows0 = rows0.filter((r) => [r.code, r.name].join(' ').toLowerCase().includes(qq));
      let tq = 0, ta = 0;
      const n = (v) => Number(String(v ?? '').replace(/,/g, '')) || 0;
      (st.rows || []).forEach((r) => { const c = st.chg[r.id] || {}; const q = n(c.qty ?? r.qty); tq += q; ta += q * n(c.rate ?? r.rate); });
      rows = rows0.slice(0, st.lim).map((r) => { const c = st.chg[r.id] || {}; const q = n(c.qty ?? r.qty), rt = n(c.rate ?? r.rate);
        return { cls: st.chg[r.id] ? 'chg' : '', on: () => {}, cells: [{ ro: true, v: r.code || '' }, { ro: true, v: r.name }, { ro: true, v: r.unit || '' },
          { ed: true, isIn: true, l: 'Opening Bal.', a: 'r', v: c.qty ?? (r.qty ? String(r.qty) : ''), on: (e) => this.setChg(r.id, { qty: e.target.value }) },
          { ed: true, isIn: true, l: 'Rate', a: 'r', v: c.rate ?? (r.rate ? String(r.rate) : ''), on: (e) => this.setChg(r.id, { rate: e.target.value }) },
          { ro: true, a: 'r', v: q ? inr(q * rt, 2) : '' },
          { ed: true, isGd: true, l: 'Godown', v: c.godownId ?? (r.godownId ? String(r.godownId) : ''), opts: gd, on: (e) => this.setChg(r.id, { godownId: e.target.value }) }] }; });
      foot = { show: true, cells: [{ v: '' }, { v: 'Total' }, { v: '' }, { v: inr(tq, 3), a: 'r' }, { v: '' }, { v: inr(ta, 2), a: 'r' }, { v: '' }] };
    } else if (sp.grid === 'ratio') {
      cols = [{ l: 'Code' }, { l: 'Account Name' }, { l: 'Ratio(%)', a: 'r' }];
      if (qq) rows0 = rows0.filter((r) => String(r.name).toLowerCase().includes(qq));
      let tot = 0; (st.rows || []).forEach((r) => { tot += Number(String((st.chg[r.id] || {}).ratio ?? r.ratio).replace(/,/g, '')) || 0; });
      rows = rows0.map((r) => ({ cls: st.chg[r.id] ? 'chg' : '', on: () => {}, cells: [{ ro: true, v: r.code || '' }, { ro: true, v: r.name }, { ed: true, isIn: true, l: 'Ratio(%)', a: 'r', v: (st.chg[r.id] || {}).ratio ?? (r.ratio ? String(r.ratio) : ''), on: (e) => this.setChg(r.id, { ratio: e.target.value }) }] }));
      foot = { show: true, cells: [{ v: '' }, { v: 'Total' }, { v: inr(tot, 2) + ' %', a: 'r' }] };
    } else if (sp.special === 'block') {
      cols = sp.cols.map((c) => ({ l: c[1] }));
      const list = rows0.map((r) => { const x = r.extra || {}; const g = r._t === 'party' ? L.groupAt.get(r.partyGroupId) : null;
        return { r, cells: [r._t === 'party' ? r.name : '—', r._t === 'party' ? (g ? g.name : '') : r.name, r._t === 'party' ? x.Blok_Rmk || '' : r.blockReason || '', r._t === 'party' ? x.Blok_Type || 'PARTY' : 'PARTY GROUP', r._t === 'party' ? x.Blok_Uname || '' : '', r._t === 'party' ? String(x.Blok_UDatetime || '').slice(0, 16) : ''] }; });
      const vis = qq ? list.filter((x) => x.cells.join(' ').toLowerCase().includes(qq)) : list;
      rows0 = vis;
      rows = vis.slice(0, st.lim).map(({ r, cells }) => ({ cls: st.cur === r._t + r.id ? 'cur' : '', on: () => this.pick(r), cells: cells.map((v) => ({ ro: true, v })) }));
    } else {
      cols = sp.cols.map((c) => ({ l: c[1], a: c[2] === 'r' ? 'r' : '' }));
      const list = rows0.map((r) => ({ r, cells: sp.cols.map((c) => { let v = cellOf(r, c[0]); if (c[2] === 'd') v = this.dmy(v); if (c[2] === 'r' && v !== '' && !isNaN(Number(v)) && c[0] !== 'creditLimit') v = String(Number(v)); return v; }) }));
      const vis = qq ? list.filter((x) => x.cells.join(' ').toLowerCase().includes(qq)) : list;
      rows0 = vis;
      rows = vis.slice(0, st.lim).map(({ r, cells }) => ({ cls: (st.cur === r.id ? 'cur' : '') + (r.isActive === false || r.isBlocked ? ' off' : ''), on: () => this.pick(r), cells: cells.map((v, i) => ({ ro: true, v, a: sp.cols[i][2] === 'r' ? 'r' : '' })) }));
    }
    const total = rows0.length; const shown = rows.length;
    return {
      ...base, title: sp.t, unknown: false, hasForm: !sp.grid, isGrid: !!sp.grid, hasList: true, fields, rates, kids, grid,
      // old FrmBrokerMst bar Upload Document (Doc_FType Mistry): the files kept against the saved party group / broker
      canUd: !!sp.person && !!st.id, openUd: () => { if (sp.person && st.id) this.setState({ ud: st.id }); },
      ud: sp.person && st.id && st.ud === st.id ? { id: st.id, title: sp.t.replace(' Master', '') + ' ' + ((st.v && st.v.name) || ''), close: () => this.setState({ ud: false }) } : null,
      editTag: st.id ? 'Editing' : '', noDel: !!st.busy || !st.id, delLabel: sp.special === 'block' ? 'Unblock' : 'Delete',
      listTitle: sp.grid ? ({ opening: 'Party Opening Balance', items: 'Item Opening Stock', ratio: 'Capital Accounts' })[sp.grid] : sp.listTitle || 'Show Record', count: st.rows ? total.toLocaleString('en-IN') + ' records' : 'Loading…',
      cols, rows, foot, none: !!st.rows && total === 0, noneMsg: qq ? 'Nothing matches' : 'No record yet — fill the form above and Save',
      more: shown < total ? 'Showing ' + shown.toLocaleString('en-IN') + ' of ' + total.toLocaleString('en-IN') + ' — type in Search to find one' : ''
    };
  }
}

/* ----- view ----- */
class MasterFormView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        <style>{CSS}</style>
      <div className={`app ${v.theme ?? ""}`} data-entry="1">
        <div className="sbw">
          <Sidebar active="mast" />
        </div>
        <div className={`main ${v.bootCls ?? ""}`}>
          <header className="hdr">
            <div className="bc">
              <DcLink className="m" href={v.hubHref}>
                Masters
              </DcLink>
              <span className="m">
                /
              </span>
              <span>
                {v.title}
              </span>
              {v.editTag ? (
                <>
                  <span className="tag t-blue">
                    {v.editTag}
                  </span>
                </>
              ) : null}
            </div>
            {v.hasForm ? (
              <>
                <button className="btn gh" type="button" onClick={v.newRec} data-enter="skip">
                  + New
                </button>
              </>
            ) : null}
          </header>
          <div className="body">
            {v.unknown ? (
              <>
                <div className="empty">
                  {"This master is not known. Go back to "}
                  <DcLink href={v.hubHref} style={{"textDecoration":"underline"}}>
                    Masters
                  </DcLink>
                  .
                </div>
              </>
            ) : null}
            {' '}
            {v.hasForm ? (
              <>
                <section className={v.frmCls} style={sx(v.frmSt)} aria-label={v.title}>
                  {(v.fields || []).map((x, $index) => (
                    <Fragment key={$index}>
                      <div className={x?.cls} style={sx(x?.st)}>
                        <label htmlFor={x?.id}>
                          {x?.l}
                          {x?.req ? (
                            <>
                              <i>
                                *
                              </i>
                            </>
                          ) : null}
                        </label>
                        {' '}
                        {x?.isText ? (
                          <>
                            <input id={x?.id} className={x?.ic} type={x?.tp} inputMode={x?.im} value={x?.v} onChange={x?.on} placeholder={x?.ph} readOnly={x?.ro} autoComplete="off" />
                          </>
                        ) : null}
                        {' '}
                        {x?.isArea ? (
                          <>
                            <textarea id={x?.id} className="fi" value={x?.v} onChange={x?.on} />
                          </>
                        ) : null}
                        {' '}
                        {x?.isSel ? (
                          <>
                            <select id={x?.id} className="fi" value={x?.v} onChange={x?.on}>
                              {(x?.opts || []).map((o, $index) => (
                                <Fragment key={$index}>
                                  <option value={o?.v}>
                                    {o?.l}
                                  </option>
                                </Fragment>
                              ))}
                            </select>
                          </>
                        ) : null}
                        {' '}
                        {x?.isChk ? (
                          <>
                            <label className="ck">
                              <input id={x?.id} type="checkbox" checked={x?.on2} onChange={x?.on} />
                              {" "}{x?.ph}
                            </label>
                          </>
                        ) : null}
                        {' '}
                        {x?.isLk ? (
                          <>
                            <div className="fw">
                              <Lookup fid={x?.id} cls="fi" rows={x?.rows} cols={x?.lcols} value={x?.v} onPick={x?.pick} ph={x?.l} noun={x?.noun} />
                            </div>
                          </>
                        ) : null}
                        {' '}
                        {x?.isMulti ? (
                          <>
                            <div className="multi" role="group" aria-label={x?.l}>
                              {(x?.opts || []).map((o, $index) => (
                                <Fragment key={$index}>
                                  <label className="ck">
                                    <input type="checkbox" checked={o?.on} onChange={o?.tog} data-enter="skip" />
                                    {" "}{o?.l}
                                  </label>
                                </Fragment>
                              ))}
                            </div>
                          </>
                        ) : null}
                      </div>
                    </Fragment>
                  ))}
                  {' '}
                  {v.rates?.show ? (
                    <>
                      <div className="sub">
                        <h4>
                          {"Tax Details "}
                          <span style={{"flex":"1"}} />
                          <button className="btn sm" type="button" onClick={v.rates?.add} data-enter="skip">
                            + Row
                          </button>
                        </h4>
                        <table>
                          <thead>
                            <tr>
                              <th className="r">
                                CGST
                              </th>
                              <th className="r">
                                SGST
                              </th>
                              <th className="r">
                                IGST
                              </th>
                              <th className="r">
                                CESS
                              </th>
                              <th>
                                Applicable Date
                              </th>
                              <th />
                            </tr>
                          </thead>
                          <tbody>
                            {(v.rates?.rows || []).map((r, $index) => (
                              <Fragment key={$index}>
                                <tr>
                                  <td>
                                    <input className="cin r" aria-label="CGST" value={r?.cgst} onChange={r?.onCgst} />
                                  </td>
                                  <td>
                                    <input className="cin r" aria-label="SGST" value={r?.sgst} onChange={r?.onSgst} />
                                  </td>
                                  <td>
                                    <input className="cin r" aria-label="IGST" value={r?.igst} onChange={r?.onIgst} />
                                  </td>
                                  <td>
                                    <input className="cin r" aria-label="CESS" value={r?.cess} onChange={r?.onCess} />
                                  </td>
                                  <td>
                                    <input className="cin" aria-label="Applicable Date" placeholder="dd-mm-yyyy" value={r?.date} onChange={r?.onDate} />
                                  </td>
                                  <td>
                                    <button className="btn sm gh" type="button" onClick={r?.del} data-enter="skip" aria-label="Delete row">
                                      ✕
                                    </button>
                                  </td>
                                </tr>
                              </Fragment>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  ) : null}
                  {' '}
                  {v.kids?.show ? (
                    <>
                      <div className="sub">
                        <h4>
                          {v.kids?.title}{" "}
                          <span className="muted">
                            {v.kids?.sub}
                          </span>
                        </h4>
                        <div style={{"maxHeight":"240px","overflow":"auto"}}>
                          <table>
                            <thead>
                              <tr>
                                {(v.kids?.cols || []).map((c, $index) => (
                                  <Fragment key={$index}>
                                    <th className={c?.a}>
                                      {c?.l}
                                    </th>
                                  </Fragment>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {(v.kids?.rows || []).map((r, $index) => (
                                <Fragment key={$index}>
                                  <tr>
                                    {(r || []).map((c, $index) => (
                                      <Fragment key={$index}>
                                        <td className={c?.a}>
                                          {c?.v}
                                        </td>
                                      </Fragment>
                                    ))}
                                  </tr>
                                </Fragment>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </>
                  ) : null}
                </section>
                <div className="act">
                  <span className={`${v.noteCls ?? ""} note`} role="status" title={v.note}>
                    {v.note}
                  </span>
                  <div style={{"flex":"1"}} />
                  {v.canUd ? (
                    <>
                      <button className="btn" type="button" onClick={v.openUd} data-enter="skip">
                        Upload Document
                      </button>
                      {' '}
                    </>
                  ) : null}
                  <button className="btn pr" type="button" onClick={v.save} disabled={v.busy} data-save="1">
                    {v.saveLabel}{" "}
                    <kbd>
                      F2
                    </kbd>
                  </button>
                  {' '}
                  <button className="btn no" type="button" onClick={v.remove} disabled={v.noDel} data-enter="skip">
                    {v.delLabel}
                  </button>
                  {' '}
                  <button className="btn" type="button" onClick={v.cancel} data-enter="skip">
                    Cancel
                  </button>
                  {' '}
                  <DcLink className="btn gh" href={v.hubHref} data-enter="skip">
                    {"Close "}
                    <kbd>
                      Esc
                    </kbd>
                  </DcLink>
                </div>
              </>
            ) : null}
            {' '}
            {v.isGrid ? (
              <>
                <div className="act">
                  {v.grid?.hasGroup ? (
                    <>
                      <label className="muted" htmlFor="g-grp" style={{"fontSize":"12.5px"}}>
                        Group
                      </label>
                      <select id="g-grp" className="fi" style={{"width":"260px"}} value={v.grid?.group} onChange={v.grid?.onGroup} data-enter="skip">
                        {(v.grid?.groups || []).map((o, $index) => (
                          <Fragment key={$index}>
                            <option value={o?.v}>
                              {o?.l}
                            </option>
                          </Fragment>
                        ))}
                      </select>
                    </>
                  ) : null}
                  {' '}
                  <span className={`${v.noteCls ?? ""} note`} role="status" title={v.note}>
                    {v.note}
                  </span>
                  <div style={{"flex":"1"}} />
                  <button className="btn pr" type="button" onClick={v.save} disabled={v.busy} data-save="1">
                    {v.saveLabel}{" "}
                    <kbd>
                      F2
                    </kbd>
                  </button>
                  {' '}
                  <button className="btn" type="button" onClick={v.cancel} data-enter="skip">
                    Cancel
                  </button>
                  {' '}
                  <DcLink className="btn gh" href={v.hubHref} data-enter="skip">
                    {"Close "}
                    <kbd>
                      Esc
                    </kbd>
                  </DcLink>
                </div>
              </>
            ) : null}
            {' '}
            {v.hasList ? (
              <>
                <section className="list" aria-label="Show Record">
                  <div className="cap">
                    <b>
                      {v.listTitle}
                    </b>
                    <span>
                      {v.count}
                    </span>
                    <input className="fi sq" type="search" placeholder="Search…" value={v.q} onChange={v.onQ} aria-label="Search records" data-enter="skip" />
                  </div>
                  <div className="tw">
                    <table>
                      <thead>
                        <tr>
                          {(v.cols || []).map((c, $index) => (
                            <Fragment key={$index}>
                              <th className={c?.a}>
                                {c?.l}
                              </th>
                            </Fragment>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {(v.rows || []).map((r, $index) => (
                          <Fragment key={$index}>
                            <tr className={r?.cls} onClick={r?.on} onDoubleClick={r?.on}>
                              {(r?.cells || []).map((c, $index) => (
                                <Fragment key={$index}>
                                  {c?.ed ? (
                                    <>
                                      <td className={c?.a}>
                                        {c?.isSel ? (
                                          <>
                                            <select className="cin" aria-label={c?.l} value={c?.v} onChange={c?.on} data-enter="skip">
                                              <option value="DR">
                                                DR
                                              </option>
                                              <option value="CR">
                                                CR
                                              </option>
                                            </select>
                                          </>
                                        ) : null}
                                        {c?.isGd ? (
                                          <>
                                            <select className="cin" aria-label={c?.l} value={c?.v} onChange={c?.on} data-enter="skip">
                                              {(c?.opts || []).map((o, $index) => (
                                                <Fragment key={$index}>
                                                  <option value={o?.v}>
                                                    {o?.l}
                                                  </option>
                                                </Fragment>
                                              ))}
                                            </select>
                                          </>
                                        ) : null}
                                        {c?.isIn ? (
                                          <>
                                            <input className="cin r" inputMode="decimal" aria-label={c?.l} value={c?.v} onChange={c?.on} data-enter="skip" />
                                          </>
                                        ) : null}
                                      </td>
                                    </>
                                  ) : null}
                                  {c?.ro ? (
                                    <>
                                      <td className={c?.a} title={c?.v}>
                                        {c?.v}
                                      </td>
                                    </>
                                  ) : null}
                                </Fragment>
                              ))}
                            </tr>
                          </Fragment>
                        ))}
                      </tbody>
                      {v.foot?.show ? (
                        <>
                          <tfoot>
                            <tr>
                              {(v.foot?.cells || []).map((c, $index) => (
                                <Fragment key={$index}>
                                  <td className={c?.a}>
                                    {c?.v}
                                  </td>
                                </Fragment>
                              ))}
                            </tr>
                          </tfoot>
                        </>
                      ) : null}
                    </table>
                    {v.none ? (
                      <>
                        <div className="empty">
                          {v.noneMsg}
                        </div>
                      </>
                    ) : null}
                    {' '}
                    {v.more ? (
                      <>
                        <div className="more">
                          {v.more}
                        </div>
                      </>
                    ) : null}
                  </div>
                </section>
              </>
            ) : null}
          </div>
        </div>
        <div className="aiw">
          <Assistant page="mast" />
        </div>
        {v.ud ? <UploadDocument entity="person" id={v.ud.id} title={v.ud.title} onClose={v.ud.close} /> : null}
      </div>
      </>
    );
  }
}

export default function MasterForm(props) {
  const theme = useTheme();
  return <MasterFormView {...props} theme={theme} />;
}
