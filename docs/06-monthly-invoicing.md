# Daily work, monthly invoice: how it works and where the limits are

*CaredIn Finance Hub · December 2026 · Explanation for CaredIn management. Not legal or tax advice: see section 6.*

## 1. The question

Professionals want a document for each day they work. Institutions want to process **one invoice per month** in their own finance system (ERP, cost control). Both are possible, as long as we are clear about which document is the **invoice** in the legal sense.

## 2. The principle

**An invoice is a legal document, not just a payment request.** Under Dutch VAT law it must, among other things:

- carry a number from the supplier's own unbroken series;
- show the date, the supplier and the customer;
- describe the service and when it was provided;
- state the amounts, and the VAT or the legal ground for exemption.

For one piece of work there can be **one invoice**. So the setup is:

| | Every worked day | Once a month |
|---|---|---|
| **Document** | **Declaration**: proof of work | **Invoice**: the legal document |
| **Content** | Date, shift, hours approved by the institution, agreed rate, supplements | **Header**: number, period, supplier, institution, PO number, cost center, due date, totals, VAT or exemption ground. **Lines**: one per worked day, referring to its declaration |
| **Invoice number** | None | Yes, from the professional's own series |
| **Legal effect** | Evidence of the work and of the approved hours | Creates the payment claim; counts for VAT and bookkeeping |

The daily declaration is what the institution approves day by day. The monthly invoice simply adds up what has already been approved, line by line. Disputes about hours are therefore settled every day, not at month end.

## 3. What the rules allow and what they rule out

**1. A daily invoice *and* a monthly invoice for the same work: not allowed.**
Two invoices for one service create two claims, so the institution could pay twice. For a professional who charges VAT, the VAT shown on an invoice is owed even if that invoice duplicates another one. The daily document must therefore never look like an invoice: no invoice number, and the words "not an invoice" on it.

**2. A daily invoice *instead of* a monthly one: allowed, but it doesn't solve the problem.**
A professional may invoice each shift separately (the platform already offers this). The institution then receives about 20 invoices a month and must book each one. A monthly **statement** listing those invoices can help with payment, but it is not an invoice and does not replace booking them.

**3. One monthly invoice for several days: allowed.**
A collective invoice covering the services of a period is normal practice. It must be issued shortly after the period: in the Netherlands, no later than the 15th of the following month.

**4. One invoice per professional, never one invoice for all professionals.**
An invoice has a single supplier: the professional. One invoice from CaredIn covering all professionals would mean CaredIn buys the work and resells it. That would:

- make CaredIn the supplier of care work, i.e. an agency (Waadi, temporary-staffing rules), the position the platform is built to avoid;
- put CaredIn between the money flows, against its own terms (art. 4.6: CaredIn never collects or pays the professional's fee);
- change the VAT position of the service, which would have to be reviewed.

What CaredIn **can** send is a monthly **overview** (not an invoice): all the month's invoices with totals per professional and per cost center, plus the e-invoice files for a single import.

**5. The professional issues the invoice, not the platform.**
CaredIn drafts the invoice on the professional's behalf. It only becomes an invoice when the professional approves it ("akkoord"). That is the moment it gets its number and its date, and the moment it may be sent.

**6. The professional chooses how often to invoice.**
Imposing a monthly rhythm on self-employed professionals weakens their independence (Wet DBA). The safer route is to make it an **agreed term of the assignment**, like the payment term already is: the institution asks for monthly invoicing and the professional accepts.

**7. An issued invoice is final.**
After it is issued, an invoice cannot be edited. A mistake is corrected with a credit note and a new invoice. This is a reason to resolve hours daily, before the month is invoiced.

**8. VAT exemption must be stated.**
Most care professionals are exempt from VAT on medical services. The invoice must then say so and give the legal ground. A professional who is not exempt must show VAT on the invoice.

**9. Retention.**
Invoices and the underlying records (declarations, approved hours) must be kept for 7 years.

## 4. What the institution's ERP needs

For an institution to process the monthly invoice automatically, it should arrive:

- **as an e-invoice (Peppol UBL)**, not only as a PDF;
- **with the institution's references**: the purchase order number on the header and the cost center (department, location) on the header and the lines;
- **with one line per worked day**, carrying the shift reference, so the ERP can check each line against the hours the institution approved itself;
- **sent to the institution's invoicing address**, not to a planner's login e-mail.

The Finance Hub proof of concept shows exactly this: a monthly invoice with daily lines as a Peppol file, checked line by line against approved hours (screen *Monthly invoice (UBL)*).

## 5. Where the CaredIn platform stands today

**Already in place:**

- a daily declaration per shift;
- monthly bundling into a collective invoice (monthly is the default);
- an invoice number from the professional's own series, assigned at akkoord.

**Still to add or fix:**

- e-invoice (UBL/Peppol) output;
- fields for the institution's PO number and cost center;
- sending to the institution's billing address;
- locking a declaration once it is part of an issued invoice (today lines can still be added);
- marking the underlying declarations as paid when the monthly invoice is paid;
- making sure an invoice number is never assigned before akkoord (today the download route can do so).

## 6. To confirm with CaredIn's tax adviser

- The deadline for issuing the monthly invoice, and how it combines with the agreed payment term.
- The wording on the daily declaration ("not an invoice") and on the invoice for exempt professionals.
- Whether invoicing frequency can be an agreed term of the assignment without affecting the professional's independence.
- The VAT and legal consequences if CaredIn ever invoiced on its own behalf (option 4). This explanation assumes it does not.

*This explanation describes the business rules and the main legal constraints as we understand them. It is not legal or tax advice.*
