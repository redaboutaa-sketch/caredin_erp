// Documents rule: identity documents and citizen service numbers (BSN) never
// stay in a support conversation. They belong in the secure upload of the app.

const DOCUMENT_NAME = /pass?port|paspoort|\bvog\b|\bbig\b|\bbsn\b|id[\s_-]?(?:card|kaart)|identiteit|rijbewijs|driving[\s_-]?licen/i;

/** File names use _ and - where a sentence has spaces. */
export function looksLikeIdentityDocument(fileName: string): boolean {
  return DOCUMENT_NAME.test(fileName.replace(/[_\-.]+/g, " "));
}

/** The check digit rule of the BSN ("elfproef"): nine digits alone would also catch phone or reference numbers. */
export function isBsn(digits: string): boolean {
  if (!/^\d{9}$/.test(digits) || digits === "000000000") return false;
  let sum = 0;
  for (let i = 0; i < 8; i++) sum += Number(digits[i]) * (9 - i);
  return (sum - Number(digits[8])) % 11 === 0;
}

export function scrubText(text: string): { text: string; removed: number } {
  let removed = 0;
  const out = text.replace(/(?<![\d+])\d{9}(?!\d)/g, (m) => (isBsn(m) ? (removed++, "[number removed]") : m));
  return { text: out, removed };
}
