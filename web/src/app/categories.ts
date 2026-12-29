// Keep these names in step with api/Categories.cs. The API rejects any other name.
export const OWN_TRANSFER = 'Own transfer';
export const PEOPLE = 'People and shops';
export const UNCATEGORISED = 'Uncategorised';

const RULES: Record<string, RegExp> = {
  'Food': /swiggy|zomato|\bfood|lunch|dinner|pizza|\bhotel|restaurant|\bchai\b|\btea\b|coffee|\bcafe\b|snack/i,
  'Groceries': /blinkit|zepto|bigbasket|jiomart|\bd-?mart\b|\bmart\b|grocer|kirana|\bration\b|\bmilk\b|doodh|sabzi/i,
  'Travel': /\buber\b|\bola\b|rapido|goamiles|irctc|\bmetro\b|\bbus\b|\bauto\b|petrol|\bfuel|\bcab\b|\btickets?\b|\btravels?\b/i,
  'Shopping': /amazon|flipkart|myntra|meesho|\bajio\b|shopping/i,
  'Bills and recharge': /recharge|\bjio\b|airtel|electricity|bijli|\bgas\b|\bwi-?fi\b|broadband|\bbills?\b/i,
  'Rent': /\brent\b|kiraya/i,
  'Health': /\bmedicals?\b|pharm|chemist|\bdoctor\b|hospital|clinic/i,
  'Education': /\bfees\b|\bschool\b|\bcollege\b|\bcourses?\b|\bbooks\b|tuition/i,
  'Entertainment': /netflix|spotify|hotstar|\bmovies?\b|bookmyshow|\bpvr\b|\bgam(?:e|es|ing)\b/i,
};

export const CATEGORIES = [...Object.keys(RULES), PEOPLE, UNCATEGORISED, OWN_TRANSFER];

/** Picks a category from the note first, then the payee name. */
export function guessCategory(payee: string, note = ''): string {
  for (const text of [note, payee]) {
    const match = Object.keys(RULES).find(name => RULES[name].test(text));
    if (match) return match;
  }
  const looksLikePersonOrShop = /\bstores?\b|traders|enterprise|@|^[a-z]+( [a-z]+){1,2}$/i;
  return looksLikePersonOrShop.test(payee) ? PEOPLE : UNCATEGORISED;
}
