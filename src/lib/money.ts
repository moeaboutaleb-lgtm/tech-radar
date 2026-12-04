export function formatMoney(cents: number): string {
  const negative = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const dollars = Math.floor(abs / 100);
  const rem = abs % 100;
  const grouped = String(dollars).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-$" : "$"}${grouped}.${String(rem).padStart(2, "0")}`;
}

export function centsFromDollars(dollars: number): number {
  return Math.round(dollars * 100);
}
