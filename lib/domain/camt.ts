// Parser for bank statements in ISO 20022 CAMT.053 (Dutch banks export this
// format daily; it is the input for automatic reconciliation).

import { parseXml, arr, text } from "./xml";
import { toCents } from "./money";
import { normalizeIban } from "./iban";

export interface CamtEntry {
  bookingDate: string;
  amountCents: number; // negative for debits
  counterpartyName: string | null;
  counterpartyIban: string | null;
  remittance: string | null;
  endToEndId: string | null;
}

export interface CamtStatement {
  statementId: string;
  iban: string;
  fromDate: string | null;
  toDate: string | null;
  openingCents: number | null;
  closingCents: number | null;
  entries: CamtEntry[];
}

function balance(bals: any[], code: string): number | null {
  const b = bals.find((x) => text(x?.Tp?.CdOrPrtry?.Cd) === code);
  if (!b) return null;
  const amount = toCents(text(b.Amt));
  return text(b.CdtDbtInd) === "DBIT" ? -amount : amount;
}

export function parseCamt053(xml: string): CamtStatement[] {
  const doc = parseXml(xml) as any;
  const root = doc?.Document?.BkToCstmrStmt;
  if (!root) throw new Error("Not a CAMT.053 file (BkToCstmrStmt missing)");
  return arr(root.Stmt).map((stmt: any) => {
    const bals = arr(stmt.Bal);
    const entries: CamtEntry[] = arr(stmt.Ntry).flatMap((ntry: any) => {
      const sign = text(ntry.CdtDbtInd) === "DBIT" ? -1 : 1;
      const bookingDate = text(ntry.BookgDt?.Dt) || text(ntry.BookgDt?.DtTm).slice(0, 10);
      const details = arr(ntry.NtryDtls).flatMap((d: any) => arr(d.TxDtls));
      if (details.length === 0) {
        return [{
          bookingDate,
          amountCents: sign * toCents(text(ntry.Amt)),
          counterpartyName: null,
          counterpartyIban: null,
          remittance: text(ntry.AddtlNtryInf) || null,
          endToEndId: null,
        }];
      }
      return details.map((tx: any) => {
        const party = sign < 0 ? tx.RltdPties?.Cdtr : tx.RltdPties?.Dbtr;
        const account = sign < 0 ? tx.RltdPties?.CdtrAcct : tx.RltdPties?.DbtrAcct;
        const amount = tx.AmtDtls?.TxAmt?.Amt ?? tx.Amt ?? ntry.Amt;
        const ustrd = arr(tx.RmtInf?.Ustrd).map(text).join(" ");
        const strd = text(tx.RmtInf?.Strd?.CdtrRefInf?.Ref);
        const e2e = text(tx.Refs?.EndToEndId);
        return {
          bookingDate,
          amountCents: sign * toCents(text(amount)),
          counterpartyName: text(party?.Nm ?? party?.Pty?.Nm) || null,
          counterpartyIban: normalizeIban(text(account?.Id?.IBAN)) || null,
          remittance: [ustrd, strd, text(ntry.AddtlNtryInf)].filter(Boolean).join(" ") || null,
          endToEndId: e2e && e2e !== "NOTPROVIDED" ? e2e : null,
        };
      });
    });
    return {
      statementId: text(stmt.Id),
      iban: normalizeIban(text(stmt.Acct?.Id?.IBAN)),
      fromDate: text(stmt.FrToDt?.FrDtTm).slice(0, 10) || null,
      toDate: text(stmt.FrToDt?.ToDtTm).slice(0, 10) || null,
      openingCents: balance(bals, "OPBD"),
      closingCents: balance(bals, "CLBD"),
      entries,
    };
  });
}
