# Contrat d'interface CaredIn ↔ ERP

Tant que l'ERP n'est pas intégré à la plateforme, les échanges se font par fichiers CSV :
- séparateur `;` ;
- encodage UTF-8, BOM accepté ;
- dates au format `AAAA-MM-JJ` (ISO 8601 accepté) ;
- montants avec virgule ou point décimal.

L'ERP accepte les deux sens de virgule (`1.234,56` et `1,234.56`). Une ligne déjà importée est mise à jour, jamais dupliquée (clé : `factuurNummer`).

Les noms de champs reprennent ceux du schéma Prisma de CaredIn. L'export peut donc être écrit par l'équipe CaredIn sans traduction.

## 1. Factures de service (CaredIn → ERP)
Fichier exemple : `samples/service-facturen.csv`. Source : modèle `ServiceFactuur` (et `Employer`).

| Colonne | Source CaredIn | Obligatoire |
|---|---|---|
| `factuurNummer` | `ServiceFactuur.factuurNummer` (`CS2026-0001`) | oui |
| `factuurDatum` | `ServiceFactuur.createdAt` | oui |
| `vervalDatum` | `createdAt + 30 jours` | non (calculée sinon) |
| `instelling` | `Employer.companyName` | oui |
| `kvk` | `Employer.kvkNumber` | non |
| `email` | `Employer.billingEmail` ou e-mail de connexion | non |
| `uren` | `ServiceFactuur.uren` | non |
| `bedragExclBtw` | `ServiceFactuur.bedrag` | oui |
| `btwBedrag` | `bedrag × CAREDIN_BTW_PERCENTAGE` | non (21 % sinon) |
| `totaalInclBtw` | HT + TVA | non |
| `betaaldAt` | `ServiceFactuur.betaaldAt` | non |
| `herinneringAt`, `aanmaningAt`, `veertienDagenBriefAt` | champs du même nom | non |

À l'import, l'ERP passe une écriture : débit 1300 Debiteuren, crédit 8000 Omzet platformfee et crédit 1710 Af te dragen btw (rubrique 1a).

## 2. Factures des professionnels (CaredIn → ERP, lecture seule)
Fichier exemple : `samples/zzp-facturen.csv`. Source : `Declaratie` (facturation par mission) et `Verzamelfactuur`.

| Colonne | Source CaredIn |
|---|---|
| `factuurNummer` | `factuurNummer` (vide avant akkoord : utiliser `nummer` ou l'id) |
| `soort` | `LOS` (Declaratie) ou `VERZAMEL` |
| `professional` | `User.name` ou `WorkerProfile.handelsnaam` |
| `instelling` | `Employer.companyName` |
| `status` | `DeclaratieStatus` |
| `bedrag` | `totaalBedrag` |
| `ingediendAt`, `goedgekeurdAt`, `akkoordAt`, `verzondenOp` (`factuurVerzondenOp`) | dates du cycle |
| `vervaldatum` | `factuurVervaltAt` |
| `betaaldAt`, `betaaldBevestigdDoor` | déclaration de paiement |
| `overgedragenAan` | société d'affacturage |
| `incassoNodig` | `true` / `false` |

Aucune écriture comptable n'est générée pour ces factures : ce ne sont pas des créances de CaredIn.

## 3. Statut de paiement (ERP → CaredIn)
`GET /receivables/export` produit un fichier avec les colonnes suivantes :
- `factuurNummer` ;
- `betaaldAt` ;
- `bron` : `BANK` si le paiement vient du rapprochement bancaire, `PLATFORM` si la plateforme l'avait déjà.

Il peut alimenter `ServiceFactuur.betaaldAt` à la place du bouton manuel de `/admin/debiteuren`, en renseignant `betaaldGeregistreerdDoor = "ERP"`.

## 4. Banque
- **Entrée :** relevé ISO 20022 **CAMT.053** (export quotidien ING, Rabobank, ABN AMRO, bunq).
- **Sortie :** fichier de virements ISO 20022 **pain.001.001.03**, à charger dans la banque. La référence end-to-end de chaque virement (`PR-AAAAMMJJ-NNN-NNN`) sert ensuite au rapprochement exact.

## 5. Factures fournisseurs
- **UBL 2.1 / Peppol BIS Billing 3.0** (`.xml`) : lu sans saisie. Le fournisseur est reconnu par son numéro de TVA, puis son numéro KvK, son IBAN, enfin son nom.
- **PDF** : lu par Claude (sortie structurée), avec un indice de confiance affiché.
- **Papier** : saisie manuelle.

## 6. Évolution prévue : API
À l'étape 3 de la feuille de route, les CSV seront remplacés par des points d'accès en lecture seule côté CaredIn, protégés par une clé d'API comme l'API `/api/v1` existante :
- `GET /api/v1/finance/service-invoices?since=` ;
- `GET /api/v1/finance/professional-invoices?since=` ;
- `POST /api/v1/finance/service-invoices/{nummer}/paid`, qui remplacera l'import du fichier de statut.
