/** Amount in words, Indian style, as on the design's invoice: 129591 → "Rupees One Lakh Twenty-Nine Thousand Five Hundred Ninety-One only" */
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const two = (n: number) => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : ''));
const three = (n: number) => [Math.floor(n / 100) ? ONES[Math.floor(n / 100)] + ' Hundred' : '', n % 100 ? two(n % 100) : ''].filter(Boolean).join(' ');

export function inWords(amount: number) {
  const n = Math.abs(amount);
  let r = Math.floor(n + 1e-9);
  const paise = Math.round((n - r) * 100);
  const crore = Math.floor(r / 1e7); r %= 1e7;
  const lakh = Math.floor(r / 1e5); r %= 1e5;
  const th = Math.floor(r / 1e3); r %= 1e3;
  const p = [crore ? `${crore >= 100 ? three(crore) : two(crore)} Crore` : '', lakh ? `${two(lakh)} Lakh` : '', th ? `${two(th)} Thousand` : '', r ? three(r) : ''].filter(Boolean);
  return `Rupees ${p.join(' ') || 'Zero'}${paise ? ` and ${two(paise)} Paise` : ''} only`;
}
