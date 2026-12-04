export const EVERYDAY_SAMPLE = {
  label: "Sample",
  note: "A simulated ledger. No bank is connected. These figures are not live.",
  categories: [
    { name: "Groceries", cents: 61240 },
    { name: "Dining & coffee", cents: 44810 },
    { name: "Books & gear", cents: 36500 },
    { name: "EV & transit", cents: 22850 },
    { name: "Home & utilities", cents: 18850 },
  ],
  entries: [
    { label: "Dec 03", merchant: "Verve Coffee", category: "Dining & coffee", cents: 675 },
    { label: "Dec 02", merchant: "Erewhon", category: "Groceries", cents: 9420 },
    { label: "Dec 01", merchant: "North corridor charging", category: "EV & transit", cents: 1840 },
    { label: "Nov 30", merchant: "A technical press", category: "Books & gear", cents: 6800 },
    { label: "Nov 29", merchant: "KazuNori", category: "Dining & coffee", cents: 4250 },
    { label: "Nov 28", merchant: "The co-op", category: "Groceries", cents: 7615 },
    { label: "Nov 26", merchant: "Keychron switches", category: "Books & gear", cents: 5400 },
    { label: "Nov 22", merchant: "Building power and water", category: "Home & utilities", cents: 6400 },
  ],
} as const;

export function everydayTotal(): number {
  return EVERYDAY_SAMPLE.categories.reduce((total, row) => total + row.cents, 0);
}
