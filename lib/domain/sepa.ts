// SEPA Credit Transfer initiation file (pain.001.001.03), accepted by all
// Dutch banks (ING, Rabobank, ABN AMRO, bunq) for batch payments.

import { normalizeIban } from "./iban";
import { fromCents } from "./money";

export interface SepaPayment {
  endToEndId: string;
  amountCents: number;
  creditorName: string;
  creditorIban: string;
  creditorBic?: string | null;
  remittance: string;
}

export interface SepaBatch {
  messageId: string;
  createdAt: string; // ISO date-time
  executionDate: string; // YYYY-MM-DD
  debtor: { name: string; iban: string; bic: string };
  payments: SepaPayment[];
}

/** Restricts text to the SEPA Latin character set and a maximum length. */
export function sepaText(value: string, max: number): string {
  const ascii = value.normalize("NFD").replace(/[̀-ͯ]/g, "");
  return ascii.replace(/[^A-Za-z0-9/\-?:().,'+ ]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function buildPain001(batch: SepaBatch): string {
  if (batch.payments.length === 0) throw new Error("A payment run needs at least one payment");
  const total = batch.payments.reduce((s, p) => s + p.amountCents, 0);
  const txs = batch.payments
    .map((p) => {
      if (p.amountCents <= 0) throw new Error(`Invalid amount for ${p.endToEndId}`);
      const agent = p.creditorBic
        ? `<CdtrAgt><FinInstnId><BIC>${esc(p.creditorBic)}</BIC></FinInstnId></CdtrAgt>`
        : "";
      return `
      <CdtTrfTxInf>
        <PmtId><EndToEndId>${esc(sepaText(p.endToEndId, 35))}</EndToEndId></PmtId>
        <Amt><InstdAmt Ccy="EUR">${fromCents(p.amountCents)}</InstdAmt></Amt>${agent}
        <Cdtr><Nm>${esc(sepaText(p.creditorName, 70))}</Nm></Cdtr>
        <CdtrAcct><Id><IBAN>${normalizeIban(p.creditorIban)}</IBAN></Id></CdtrAcct>
        <RmtInf><Ustrd>${esc(sepaText(p.remittance, 140))}</Ustrd></RmtInf>
      </CdtTrfTxInf>`;
    })
    .join("");

  return `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.03">
  <CstmrCdtTrfInitn>
    <GrpHdr>
      <MsgId>${esc(sepaText(batch.messageId, 35))}</MsgId>
      <CreDtTm>${batch.createdAt.slice(0, 19)}</CreDtTm>
      <NbOfTxs>${batch.payments.length}</NbOfTxs>
      <CtrlSum>${fromCents(total)}</CtrlSum>
      <InitgPty><Nm>${esc(sepaText(batch.debtor.name, 70))}</Nm></InitgPty>
    </GrpHdr>
    <PmtInf>
      <PmtInfId>${esc(sepaText(batch.messageId, 35))}</PmtInfId>
      <PmtMtd>TRF</PmtMtd>
      <BtchBookg>true</BtchBookg>
      <NbOfTxs>${batch.payments.length}</NbOfTxs>
      <CtrlSum>${fromCents(total)}</CtrlSum>
      <PmtTpInf><SvcLvl><Cd>SEPA</Cd></SvcLvl></PmtTpInf>
      <ReqdExctnDt>${batch.executionDate}</ReqdExctnDt>
      <Dbtr><Nm>${esc(sepaText(batch.debtor.name, 70))}</Nm></Dbtr>
      <DbtrAcct><Id><IBAN>${normalizeIban(batch.debtor.iban)}</IBAN></Id></DbtrAcct>
      <DbtrAgt><FinInstnId><BIC>${esc(batch.debtor.bic)}</BIC></FinInstnId></DbtrAgt>
      <ChrgBr>SLEV</ChrgBr>${txs}
    </PmtInf>
  </CstmrCdtTrfInitn>
</Document>
`;
}
