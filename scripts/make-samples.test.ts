// Run with: npx vitest run scripts/make-samples.test.ts --dir scripts
// Writes the demo files in samples/ from the same builders the app uses.
import { it } from "vitest";
import fs from "node:fs";
import { buildUbl } from "@/lib/demo/builders";
import { addDays } from "@/lib/domain/money";

it("writes sample files", () => {
  const T = new Date().toISOString().slice(0, 10);
  const write = (f: string, s: string) => fs.writeFileSync(`samples/${f}`, s);
  write("meijer-advies.xml", buildUbl({
    number: "2026/0503", issueDate: T, dueDate: addDays(T, 30),
    supplier: { name: "Meijer & Partners Advocaten", country: "NL", vat: "NL812233445B01", kvk: "34112233", iban: "NL97INGB1303290856", street: "Herengracht 210", city: "Amsterdam" },
    lines: [{ description: "Review of the updated user agreement (3.5 h)", quantity: 3.5, netCents: 85_750, vatPercent: 21 }],
  }));
  write("vandijk-overrun.xml", buildUbl({
    number: "VDS-2026-044", issueDate: T, dueDate: addDays(T, 30),
    supplier: { name: "Van Dijk Software", country: "NL", vat: "NL004455667B01", kvk: "85566778", iban: "NL05BUNQ1227468142", city: "Amersfoort" },
    orderRef: "PO-2026-0011",
    lines: [
      { description: "iOS app: App Store review fixes (20 h)", quantity: 20, netCents: 160_000, vatPercent: 21 },
      { description: "iOS app: accessibility pass (12 h)", quantity: 12, netCents: 96_000, vatPercent: 21 },
    ],
  }));
  write("checkly-new-supplier.xml", buildUbl({
    number: "CHK-2026-11-5531", issueDate: T, dueDate: addDays(T, 14),
    supplier: { name: "Checkly GmbH", country: "DE", vat: "DE321987654", street: "Wallstrasse 1", city: "Berlin" },
    lines: [{ description: "Checkly Team plan (monthly)", quantity: 1, netCents: 6_400, vatPercent: 0, category: "AE" }],
  }));
  const inst = ["Zorggroep De Linde;41001001;crediteuren@delinde.example", "Woonzorg Parkzicht;41001005;finance@parkzicht.example", "Wijkzorg Oost;41001008;admin@wijkzorgoost.example"];
  const rows = [[184, 0], [64, 1], [120, 2]].map(([h, i], k) => {
    const net = h * 300; const vat = Math.round(net * 0.21);
    return [`CS2026-${String(140 + k).padStart(4, "0")}`, T, addDays(T, 30), inst[i], h, (net / 100).toFixed(2), (vat / 100).toFixed(2), ((net + vat) / 100).toFixed(2), "", "", "", ""].join(";");
  });
  write("service-facturen.csv", ["factuurNummer;factuurDatum;vervalDatum;instelling;kvk;email;uren;bedragExclBtw;btwBedrag;totaalInclBtw;betaaldAt;herinneringAt;aanmaningAt;veertienDagenBriefAt", ...rows].join("\n") + "\n");
  write("zzp-facturen.csv", [
    "factuurNummer;soort;professional;instelling;status;bedrag;ingediendAt;goedgekeurdAt;akkoordAt;verzondenOp;vervaldatum;betaaldAt;betaaldBevestigdDoor;overgedragenAan;incassoNodig",
    `MBOEX-2026-0090;LOS;M. de Boer;Zorggroep De Linde;GOEDGEKEURD;340,00;${addDays(T, -40)};${addDays(T, -38)};${addDays(T, -37)};${addDays(T, -37)};${addDays(T, -7)};;;;false`,
    `SELAX-2026-0091;VERZAMEL;S. El Amrani;GGZ Kompas Utrecht;BETAALD;2.125,00;${addDays(T, -30)};${addDays(T, -29)};${addDays(T, -28)};${addDays(T, -28)};${addDays(T, 2)};${addDays(T, -3)};EMPLOYER;;false`,
  ].join("\n") + "\n");
});
