# Audit du processus de facturation de CaredIn

**Périmètre :** dépôt `Eliasje0495/caredin`, branche `main`, commit `c4bd477` du 27/11/2026.
**Méthode :** lecture du code uniquement. Aucune modification n'a été faite dans le dépôt CaredIn. Les chemins `fichier:ligne` renvoient à ce commit.
**Date :** 30/11/2026.

## 1. Synthèse

CaredIn gère trois flux de factures très différents. Seul le deuxième est un vrai flux financier pour CaredIn :

| Flux | Émetteur → destinataire | Qui encaisse | Rôle de CaredIn |
|---|---|---|---|
| Factures des professionnels (`Declaratie`, `Verzamelfactuur`) | zzp'er → établissement | Le professionnel, directement | Rédige la facture au nom du professionnel, l'envoie, relance. **Ne touche jamais l'argent** (CGU art. 4.6, Wet DBA). |
| Factures de service (`ServiceFactuur`, numéros `CS2026-xxxx`) | CaredIn → établissement | CaredIn | Chiffre d'affaires propre : 3 €/heure HT (7,5 % pour les forfaits), TVA 21 %. |
| Crédits (`CreditTransactie`) | Apple / Google → établissement | Apple / Google, puis reversement à CaredIn | Les stores sont vendeurs officiels et gèrent la TVA. CaredIn reçoit un reversement net de commission. |

Côté **achats** (purchase-to-pay), la plateforme ne contient rien : les factures des fournisseurs de CaredIn (hébergement, SaaS, IA, développeurs freelance, marketing, avocats, bureaux) sont traitées hors application. Il n'y a ni bons de commande, ni circuit d'approbation, ni fichier de paiement, ni rapprochement bancaire.

**Conclusion :** la facturation sortante est riche et juridiquement soignée. Ce qui manque est le **back-office financier** : encaissements pointés à la main, aucune comptabilisation, aucune gestion des fournisseurs, aucune vue de trésorerie. C'est le périmètre de l'ERP proposé.

## 2. Acteurs

| Acteur | Actions dans le processus |
|---|---|
| Professionnel (zzp'er) | Déclare ses heures ou une déclaration libre, choisit sa périodicité de facturation, **donne son accord (akkoord)** qui émet la facture, déclare l'affacturage, confirme le paiement ou signale un non-paiement. |
| Établissement (et ses comptes d'équipe) | Valide ou conteste les heures et les déclarations, choisit la périodicité des factures de service, paie hors plateforme, confirme le paiement, exporte l'état UBD et le CSV de factures. |
| Admin CaredIn | Tranche les litiges d'heures, **coche « payé » à la main** sur les factures de service (`/admin/debiteuren`), traite les signaux de recouvrement. |
| Tâches planifiées | Validation automatique, relances, regroupement des factures, factures de service périodiques, relances débiteurs, remboursements de crédits. |
| Société d'affacturage | Reçoit la facture par e-mail si le professionnel a cédé sa créance. |
| Apple / Google | Vendent les crédits, gèrent les remboursements. |

## 3. Flux 1 : factures des professionnels

### 3.1 Création
- **Chemin normal :** l'établissement valide les heures du check-out. `finalizeCheckoutApproval` (`lib/checkout-finalize.ts:10-92`) crée la déclaration directement au statut `GOEDGEKEURD`, avec la commission plateforme `heures × platformFeePerHour`.
- **Validation automatique du check-out après 7 jours** (`app/api/cron/auto-approve/route.ts:19-90`) : la déclaration est créée au statut `INGEDIEND`, puis validée automatiquement 7 jours plus tard. Dans le pire cas, il s'écoule 14 jours avant que la facture puisse être émise.
- **Déclaration libre** par le professionnel (`POST /api/declaraties`), et lignes supplémentaires (frais de déplacement, matériel).

### 3.2 Cycle de vie

```mermaid
stateDiagram-v2
  [*] --> CONCEPT: déclaration libre
  [*] --> INGEDIEND: check-out validé automatiquement
  [*] --> GOEDGEKEURD: heures validées par l'établissement
  CONCEPT --> INGEDIEND: le professionnel soumet
  INGEDIEND --> GOEDGEKEURD: l'établissement valide, ou automatiquement à J+7
  INGEDIEND --> IN_DISPUTE: l'établissement conteste les heures
  IN_DISPUTE --> INGEDIEND: correction acceptée ou refusée
  INGEDIEND --> AFGEWEZEN: rejet (définitif)
  GOEDGEKEURD --> Émise: akkoord du professionnel (numéro + échéance)
  Émise --> BETAALD: l'une des deux parties déclare le paiement
  BETAALD --> [*]
```

- **L'akkoord est le moment juridique d'émission** (art. 224 directive TVA, auto-facturation par un tiers). Il attribue le numéro dans la série unique du professionnel (`lib/factuurNummer.ts`, art. 35a Wet OB) et fixe l'échéance à 14 ou 30 jours. Rien n'est envoyé sans akkoord.
- **Le paiement est une déclaration** de l'établissement ou du professionnel (`app/api/declaraties/[id]/route.ts`, action `betaald`). Il n'est jamais vérifié, car CaredIn ne voit pas le compte bancaire du professionnel.
- **Relances** (`app/api/cron/declaratie-herinnering`) :
  - à l'établissement, à J-5 et J+1 de l'échéance ;
  - aux deux parties, à J+14 ;
  - signal `incassoNodig` pour un humain si le professionnel signale un non-paiement resté sans réponse.

### 3.3 Factures groupées (`Verzamelfactuur`)
Par défaut, le professionnel est facturé mensuellement (`WorkerProfile.factuurPeriode`). La tâche `verzamelfactuur-klaarmaken` regroupe chaque jour les déclarations validées des périodes closes, par établissement. Le bouton « Factureer nu » permet de facturer immédiatement. Le cycle est ensuite le même : akkoord, envoi, paiement déclaré.

## 4. Flux 2 : factures de service CaredIn (le chiffre d'affaires)

- **Commission :** `Shift.platformFeePerHour`, 3 € par défaut (`prisma/schema.prisma:1059`). Aucune interface ne permet de la modifier. Pour les forfaits, la commission est de 7,5 % (`lib/project-pricing.ts`).
- **Facture par déclaration ou par période :** au choix de l'établissement (par jour, semaine, 2 semaines ou 4 semaines). La tâche `service-facturen-periode` tourne chaque jour à 05:30 (`lib/serviceFactuurPeriode.ts`).
- **Numérotation :** une seule série `CS{AAAA}-{NNNN}` pour toute la plateforme.
- **TVA :** taux lu dans la variable d'environnement `CAREDIN_BTW_PERCENTAGE` (21 par défaut). Seul le montant HT est stocké ; la TVA est recalculée à l'affichage.
- **Relances débiteurs** (`lib/debiteuren.ts`, tâche `debiteuren`) :
  - rappel à échéance + 1 jour ;
  - mise en demeure (aanmaning) à + 14 jours ;
  - lettre de 14 jours avec frais de recouvrement légaux à + 28 jours ;
  - signal de recouvrement 15 jours plus tard.
  - Ces relances ne s'appliquent qu'aux factures créées depuis le 07/10/2026.
- **Encaissement : manuel.** Un admin clique « payé » en comparant avec le relevé bancaire (`app/api/admin/debiteuren/[id]/route.ts:27-31`). Il n'y a pas de flux bancaire.

## 5. Flux 3 : crédits
- Packs de 15 € à 150 € vendus via Google Play et l'App Store, au taux de 10 crédits par euro (`lib/credits.ts`). Les crédits n'ont pas de valeur monétaire (CGU 8.7-8.12).
- `CreditTransactie` ne stocke **ni montant en euros, ni TVA, ni identifiant de commande**. Le reversement des stores n'est rapproché nulle part.

## 6. Constats

### 6.1 Tâches manuelles
| # | Tâche manuelle aujourd'hui | Où | Automatisable par |
|---|---|---|---|
| M1 | Cocher « payé » sur chaque facture de service, contre le relevé bancaire | `/admin/debiteuren` | Rapprochement bancaire CAMT.053 |
| M2 | Pointer une fois l'historique des factures antérieures au 07/10/2026 (phase « CONTROLEREN ») | `lib/debiteuren.ts` | Même rapprochement, appliqué à l'historique |
| M3 | Traiter les factures fournisseurs (réception, contrôle, approbation, paiement) | hors application | Module purchase-to-pay |
| M4 | Saisir la comptabilité (chiffre d'affaires, TVA, achats) | chez le comptable | Écritures générées par événement |
| M5 | Rapprocher les reversements Apple / Google des crédits | nulle part | Règle de rapprochement plus stockage du montant en euros |
| M6 | Décider du recouvrement (`incassoNodig`) | e-mail à l'admin | File de travail avec frais légaux calculés |

### 6.2 Anomalies relevées dans le code
À transmettre à l'équipe CaredIn. Aucune n'a été corrigée, conformément à la consigne.

| # | Constat | Preuve | Impact |
|---|---|---|---|
| A1 | La page admin des débiteurs calcule le TTC avec `× 1.21` en dur et ignore `CAREDIN_BTW_PERCENTAGE` | `app/admin/(beheer)/debiteuren/page.tsx:47` | Montant affiché faux si le taux change |
| A2 | Le téléchargement de la facture peut attribuer le numéro et l'échéance **avant l'akkoord** | `app/api/declaraties/[id]/factuur/route.ts` → `lib/factuurGenereren.ts:40-53` | Contredit la règle art. 224 documentée dans le code ; risque de trous dans la série |
| A3 | La date de facture imprimée est `createdAt`, pas la date d'akkoord | `lib/factuurGenereren.ts:67` | Date légale d'émission incohérente avec l'export comptable, qui utilise `akkoordAt` |
| A4 | Le paiement d'une facture groupée ne passe pas les déclarations liées à `BETAALD` | `app/api/verzamelfacturen/[id]` et `app/api/employer/financieel` | L'état UBD sous-estime les montants payés |
| A5 | Une ligne peut être ajoutée à une déclaration déjà incluse dans une facture groupée émise | `app/api/declaraties/[id]/regels` | Total de la facture groupée faux après émission |
| A6 | Deux méthodes de numérotation `CS` (comptage et max+1) coexistent | `lib/serviceFactuurGenereren.ts:119-123`, `lib/serviceFactuurPeriode.ts` | Collision de numéros possible |
| A7 | Les factures des professionnels partent vers l'e-mail de connexion de l'établissement, pas vers son adresse de facturation | `lib/factuurVersturen.ts` | Factures perdues chez les grands établissements (service comptable distinct) |
| A8 | Aucun avoir (credit note) n'existe, pour aucun type de facture | tout le domaine | Impossible de corriger une facture émise proprement |
| A9 | Pas de numéro de TVA ni d'IBAN pour l'établissement ; pas de numéro de bon de commande client | `prisma/schema.prisma` (Employer) | Bloquant pour l'e-facturation Peppol et pour les grands comptes qui exigent un numéro de commande |
| A10 | Pour les professionnels non exonérés, la facture n'affiche aucune TVA | `lib/factuur.tsx:280-295` | À vérifier : `btwVrijgesteld` vaut vrai par défaut |

### 6.3 Contraintes que l'ERP doit respecter
1. **CaredIn n'encaisse ni ne paie jamais la rémunération d'un professionnel** (CGU art. 4.6, Wet DBA, Waadi). Dans l'ERP, les factures des professionnels sont donc **affichées en lecture seule**. Ce ne sont jamais des créances de CaredIn.
2. **Pas de numéro ni d'émission avant l'akkoord** du professionnel (art. 224 directive TVA).
3. **Une série de numéros sans trou par émetteur** (art. 35a Wet OB). Une facture émise ne se modifie pas ; on la corrige par avoir.
4. **Barème légal des frais de recouvrement** (art. 6:96 BW) et lettre de 14 jours avant toute mise en recouvrement. Ne jamais lancer d'action automatique pour une créance d'un professionnel.
5. Les comptes de test (`isTestAccount`) sont exclus de tout export fiscal.
6. Conservation des pièces comptables : 7 ans.

## 7. Besoins retenus pour l'ERP
1. **Purchase-to-pay complet** pour les achats de CaredIn :
   - bons de commande et contrats ;
   - réception des factures UBL, PDF et papier ;
   - contrôles automatiques ;
   - approbations par seuil avec séparation des tâches ;
   - fichier de virement SEPA ;
   - comptabilisation.
2. **Rapprochement bancaire automatique** (CAMT.053) pour les factures fournisseurs **et** pour les factures de service. Cela supprime M1 et M2.
3. **Créances de CaredIn** : import des factures de service, relances identiques à la plateforme, renvoi du statut « payé » vers la plateforme.
4. **Suivi en lecture seule** des factures des professionnels : retards par établissement, akkoords en attente, signaux de recouvrement.
5. **Grand livre et brouillon de déclaration de TVA**, y compris l'autoliquidation des fournisseurs étrangers (Vercel, Anthropic, Azure…).
6. **Piste d'audit** complète : qui a fait quoi, et ce que le système a fait seul.
