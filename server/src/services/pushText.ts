/**
 * The Customer app's notifications in the customer's language (English, Gujarati, Hindi — the language they chose in
 * the app, kept with their preferences). Each notice is one template per language with {names} filled in; figures,
 * bill numbers, yarn names and ₹ stay as they are.
 */
export type Lang = 'en' | 'gu' | 'hi';
type Tpl = { title: string; body: string };

const T: Record<string, Record<Lang, Tpl>> = {
  orderApproved: {
    en: { title: 'Order approved', body: 'Your order {no} ({qty} kg) is approved. We will tell you when it is dispatched.' },
    gu: { title: 'ઓર્ડર મંજૂર', body: 'તમારો ઓર્ડર {no} ({qty} kg) મંજૂર થયો. રવાના થશે ત્યારે જણાવીશું.' },
    hi: { title: 'ऑर्डर मंज़ूर', body: 'आपका ऑर्डर {no} ({qty} kg) मंज़ूर हो गया। रवाना होने पर बताएँगे।' }
  },
  orderRejected: {
    en: { title: 'Order not approved', body: 'Your order {no} was not approved{reason}. Please call us for help.' },
    gu: { title: 'ઓર્ડર મંજૂર નથી', body: 'તમારો ઓર્ડર {no} મંજૂર થયો નથી{reason}. મદદ માટે અમને ફોન કરો.' },
    hi: { title: 'ऑर्डर मंज़ूर नहीं', body: 'आपका ऑर्डर {no} मंज़ूर नहीं हुआ{reason}। मदद के लिए हमें फ़ोन करें।' }
  },
  ratesOut: {
    en: { title: 'Today’s rates are out', body: '{n} rates updated. Tap to see today’s rates and book your order.' },
    gu: { title: 'આજના ભાવ આવી ગયા', body: '{n} ભાવ બદલાયા. આજના ભાવ જોવા અને ઓર્ડર બુક કરવા દબાવો.' },
    hi: { title: 'आज के भाव आ गए', body: '{n} भाव बदले। आज के भाव देखने और ऑर्डर बुक करने के लिए दबाएँ।' }
  },
  bill: {
    en: { title: 'Bill {no} · ₹ {amount}', body: '{what}{due}. We will tell you when it is dispatched.' },
    gu: { title: 'બિલ {no} · ₹ {amount}', body: '{what}{due}. રવાના થશે ત્યારે જણાવીશું.' },
    hi: { title: 'बिल {no} · ₹ {amount}', body: '{what}{due}। रवाना होने पर बताएँगे।' }
  },
  billDispatched: {
    en: { title: 'Bill {no} · dispatched', body: '{what} · ₹ {amount}. E-way bill {ewb}{via}.' },
    gu: { title: 'બિલ {no} · રવાના', body: '{what} · ₹ {amount}. ઇ-વે બિલ {ewb}{via}.' },
    hi: { title: 'बिल {no} · रवाना', body: '{what} · ₹ {amount}। ई-वे बिल {ewb}{via}।' }
  },
  dispatched: {
    en: { title: 'Dispatched: {no}', body: '{what}. E-way bill {ewb}{via}.' },
    gu: { title: 'રવાના: {no}', body: '{what}. ઇ-વે બિલ {ewb}{via}.' },
    hi: { title: 'रवाना: {no}', body: '{what}। ई-वे बिल {ewb}{via}।' }
  },
  payment: {
    en: { title: 'Payment received · ₹ {amount}', body: 'Thank you. Receipt {no} of {date} is in your ledger.' },
    gu: { title: 'ચુકવણી મળી · ₹ {amount}', body: 'આભાર. {date} ની જમા રસીદ {no} તમારા ખાતામાં છે.' },
    hi: { title: 'भुगतान मिला · ₹ {amount}', body: 'धन्यवाद। {date} की रसीद {no} आपके खाते में है।' }
  },
  billDue: {
    en: { title: 'Bill {nos} is due', body: '₹ {amount} was due on {date}. Please arrange the payment. Thank you.' },
    gu: { title: 'બિલ {nos} ની મુદત થઈ', body: '₹ {amount} ની મુદત {date} હતી. કૃપા કરી ચુકવણી કરશો. આભાર.' },
    hi: { title: 'बिल {nos} देय है', body: '₹ {amount} {date} को देय था। कृपया भुगतान करें। धन्यवाद।' }
  },
  billsDue: {
    en: { title: '{n} bills are due', body: '{nos} · ₹ {amount} was due on {date}. Please arrange the payment. Thank you.' },
    gu: { title: '{n} બિલની મુદત થઈ', body: '{nos} · ₹ {amount} ની મુદત {date} હતી. કૃપા કરી ચુકવણી કરશો. આભાર.' },
    hi: { title: '{n} बिल देय हैं', body: '{nos} · ₹ {amount} {date} को देय था। कृपया भुगतान करें। धन्यवाद।' }
  },
  counterRate: {
    en: { title: 'New rate for your sauda', body: '{no}: sales can book it at ₹ {rate}/kg. Open the app to accept or decline.' },
    gu: { title: 'તમારા સોદા માટે નવો ભાવ', body: '{no}: સેલ્સ ₹ {rate}/kg માં બુક કરી શકે છે. સ્વીકારવા કે ના પાડવા એપ ખોલો.' },
    hi: { title: 'आपके सौदे के लिए नया भाव', body: '{no}: सेल्स ₹ {rate}/kg पर बुक कर सकता है। मानने या मना करने के लिए ऐप खोलें।' }
  }
};
/** small words used inside the templates */
const W: Record<string, Record<Lang, string>> = {
  due: { en: ' · due {date}', gu: ' · મુદત {date}', hi: ' · देय {date}' },
  vehicle: { en: 'vehicle {no}', gu: 'ગાડી {no}', hi: 'गाड़ी {no}' }
};

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k: string) => (k in v ? String(v[k]) : m));

/** a notice in a language */
export function text(key: keyof typeof T, lang: Lang, v: Record<string, string | number>) {
  const t = T[key][lang] ?? T[key].en;
  return { title: fill(t.title, v), body: fill(t.body, v) };
}
/** a small word in a language */
export const word = (key: keyof typeof W, lang: Lang, v: Record<string, string | number> = {}) => fill(W[key][lang] ?? W[key].en, v);

/** the app's preference ('ગુજરાતી' …) as a language */
export const langOfPref = (p: unknown): Lang => (p === 'ગુજરાતી' ? 'gu' : p === 'हिन्दी' ? 'hi' : 'en');
