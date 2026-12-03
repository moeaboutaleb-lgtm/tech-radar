const VENDOR_HOST_PATTERNS: RegExp[] = [
  /(?:^|\.)openai\.com$/i,
  /(?:^|\.)anthropic\.com$/i,
  /(?:^|\.)ai\.google(?:apis)?\.com$/i,
  /(?:^|\.)blog\.google$/i,
  /(?:^|\.)developers\.googleblog\.com$/i,
  /(?:^|\.)microsoft\.com$/i,
  /(?:^|\.)blogs\.microsoft\.com$/i,
  /(?:^|\.)azure\.microsoft\.com$/i,
  /(?:^|\.)developer\.apple\.com$/i,
  /(?:^|\.)apple\.com$/i,
  /(?:^|\.)aws\.amazon\.com$/i,
  /(?:^|\.)meta\.com$/i,
  /(?:^|\.)ai\.meta\.com$/i,
  /(?:^|\.)nvidia\.com$/i,
  /(?:^|\.)developer\.nvidia\.com$/i,
  /(?:^|\.)cohere\.com$/i,
  /(?:^|\.)mistral\.ai$/i,
  /(?:^|\.)cloudflare\.com$/i,
];

const VENDOR_PATH_HINTS = [
  "/changelog",
  "/whats-new",
  "/release-notes",
  "/product-updates",
  "/blog/product",
  "/newsroom",
  "/about-aws/whats-new",
  "/updates",
];

export function vendorSignal(url: string): { isVendor: boolean; penalty: number } {
  let host = "";
  let path = "";
  try {
    const u = new URL(url);
    host = u.hostname.replace(/^www\./, "");
    path = u.pathname.toLowerCase();
  } catch {
    return { isVendor: false, penalty: 0 };
  }

  const hostMatch = VENDOR_HOST_PATTERNS.some((re) => re.test(host));
  const pathMatch = VENDOR_PATH_HINTS.some((hint) => path.includes(hint));

  if (hostMatch && pathMatch) {
    // Official product/changelog pages — hard exclude via max penalty filter.
    return { isVendor: true, penalty: 1 };
  }
  if (hostMatch) {
    // Vendor domain but not clearly a changelog — strong downrank.
    return { isVendor: true, penalty: 0.65 };
  }
  return { isVendor: false, penalty: 0 };
}

export function shouldHardExclude(penalty: number): boolean {
  return penalty >= 1;
}
