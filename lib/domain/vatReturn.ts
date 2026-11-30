// Draft "aangifte omzetbelasting" computed from the ledger's VAT-tagged lines.

export interface VatLine {
  vatBox: string | null;
  vatBaseCents: number | null;
  debitCents: number;
  creditCents: number;
  account: string;
}

export interface VatBox {
  box: string;
  label: string;
  baseCents: number;
  vatCents: number;
}

const LABELS: Record<string, string> = {
  "1a": "Supplies/services taxed at 21%",
  "1b": "Supplies/services taxed at 9%",
  "1e": "Supplies/services taxed at 0% or not taxed",
  "4a": "Services from outside the EU (reverse charge)",
  "4b": "Services from EU countries (reverse charge)",
  "5b": "Input VAT (voorbelasting)",
};

export function vatReturn(lines: VatLine[]): { boxes: VatBox[]; dueCents: number; deductibleCents: number; payableCents: number } {
  const map = new Map<string, VatBox>();
  for (const l of lines) {
    if (!l.vatBox) continue;
    const box = map.get(l.vatBox) ?? { box: l.vatBox, label: LABELS[l.vatBox] ?? l.vatBox, baseCents: 0, vatCents: 0 };
    const amount = l.vatBox === "5b" ? l.debitCents - l.creditCents : l.creditCents - l.debitCents;
    box.vatCents += amount;
    if (l.vatBox !== "5b") box.baseCents += Math.sign(amount || 1) * (l.vatBaseCents ?? 0);
    map.set(l.vatBox, box);
  }
  const boxes = ["1a", "1b", "1e", "4a", "4b", "5b"].map(
    (b) => map.get(b) ?? { box: b, label: LABELS[b], baseCents: 0, vatCents: 0 },
  );
  const dueCents = boxes.filter((b) => b.box !== "5b").reduce((s, b) => s + b.vatCents, 0);
  const deductibleCents = boxes.find((b) => b.box === "5b")!.vatCents;
  return { boxes, dueCents, deductibleCents, payableCents: dueCents - deductibleCents };
}
