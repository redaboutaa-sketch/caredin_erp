# Proposition : un ERP de gestion des factures pour CaredIn

**Statut :** proposition et POC, à valider avec l'équipe CaredIn.
**Prérequis :** l'audit du processus actuel ([01-audit-facturation.md](01-audit-facturation.md)).

## 1. Objectif
Doter CaredIn d'un back-office financier qui :
1. traite les **achats de bout en bout** (purchase-to-pay), de la commande au paiement, avec un minimum de saisie et des contrôles qui évitent les erreurs et la fraude ;
2. **encaisse sans pointage manuel** les factures de service ;
3. donne à tout moment la position de **trésorerie, des dettes, des créances et de la TVA** ;
4. reste **séparé de la plateforme** dans un premier temps. Il est alimenté par les exports de la plateforme et par la banque, sans modifier le dépôt CaredIn.

## 2. Périmètre fonctionnel

```mermaid
flowchart LR
  subgraph P2P[Purchase to pay]
    PO[Bons de commande<br/>et contrats] --> IN[Boîte de réception<br/>UBL · PDF IA · saisie]
    IN --> CTRL[Contrôles<br/>automatiques]
    CTRL --> APP[Approbation<br/>par seuil]
    APP --> PAY[Fichier SEPA<br/>pain.001]
  end
  subgraph O2C[Order to cash]
    SF[Factures de service<br/>import plateforme] --> DUN[Relances<br/>règles plateforme]
    ZZP[Factures des professionnels<br/>lecture seule]
  end
  BANK[Relevé bancaire<br/>CAMT.053] --> REC[Rapprochement<br/>automatique]
  PAY --> REC
  SF --> REC
  REC --> GL[Grand livre<br/>et TVA]
  APP --> GL
  SF --> GL
```

| Module | Ce qu'il fait | Problème réglé (audit) |
|---|---|---|
| Fournisseurs | Fiche fournisseur, paramètres d'imputation (compte, centre de coût, TVA), mode de paiement, **gel des paiements quand l'IBAN change** | Fraude au changement de RIB |
| Bons de commande et contrats | Engagement avant la facture : achat ponctuel avec budget, ou abonnement avec montant mensuel attendu et tolérance | Aucun engagement aujourd'hui |
| Boîte de réception | UBL 2.1 / Peppol BIS 3 lu exactement ; PDF lu par Claude ; saisie manuelle | M3 |
| Contrôles | Fournisseur connu, IBAN valide et vérifié, doublon, cohérence des totaux, TVA et autoliquidation, imputation complète, rapprochement avec la commande, dates | Erreurs et doublons |
| Approbation | Circuit selon le montant et les alertes ; séparation des tâches ; propriétaire du centre de coût | Aucun contrôle interne |
| Paiements | Proposition de paiement à l'échéance, fichier SEPA pain.001 accepté par ING, Rabobank, ABN AMRO et bunq | Paiements un par un |
| Banque | Import CAMT.053, rapprochement automatique par niveau de confiance, file de revue | M1, M2, M5 |
| Créances | Import des factures de service, relances identiques à `lib/debiteuren.ts`, frais légaux, renvoi du statut « payé » vers la plateforme | M1, M6 |
| Factures des professionnels | Suivi en lecture seule : retards par établissement, akkoords en attente, affacturage | Visibilité, sans risque Wet DBA |
| Grand livre et TVA | Écriture par événement, balance, brouillon de déclaration (rubriques 1a, 4a, 4b, 5b) | M4 |
| Piste d'audit | Chaque action humaine ou automatique est horodatée | Contrôle interne, expert-comptable |

**Hors périmètre volontaire :**
- l'encaissement ou le paiement des factures des professionnels (interdit par le modèle juridique) ;
- la paie ;
- les immobilisations ;
- la consolidation.

## 3. Processus cible purchase-to-pay

```mermaid
sequenceDiagram
  participant D as Demandeur
  participant ERP as ERP
  participant F as Fournisseur
  participant BO as Budget owner
  participant FM as Finance manager
  participant B as Banque
  D->>ERP: bon de commande ou contrat
  F->>ERP: facture (Peppol UBL ou PDF)
  ERP->>ERP: lecture et imputation par défaut
  ERP->>ERP: 8 contrôles
  alt échec d'un contrôle
    ERP->>FM: file d'exceptions
  else conforme, rapprochée, ≤ 500 € HT
    ERP->>ERP: approbation automatique (touchless)
  else sinon
    ERP->>BO: approbation (puis FM au-delà de 2 500 € ou si alerte, puis owner au-delà de 10 000 €)
  end
  ERP->>ERP: écriture comptable
  FM->>ERP: lot de paiement
  ERP->>B: fichier SEPA pain.001
  B->>ERP: relevé CAMT.053
  ERP->>ERP: facture payée et écriture de règlement
```

### 3.1 Règles d'approbation (paramétrables)
| Situation | Approbateurs |
|---|---|
| Tous les contrôles passent, facture rapprochée d'un contrat ou d'une commande, ≤ 500 € HT, fournisseur connu (enregistré depuis plus de 30 jours ou déjà payé) | Aucun : approbation automatique |
| ≤ 2 500 € HT | Propriétaire du centre de coût |
| > 2 500 € HT, ou un contrôle en alerte (écart de prix, doublon possible) | Propriétaire du centre de coût, puis finance manager |
| > 10 000 € HT | Propriétaire du centre de coût, puis finance manager, puis owner |

**Séparation des tâches :**
- la personne qui saisit une facture ne peut pas l'approuver ;
- une même personne ne peut pas occuper deux étapes ;
- un changement d'IBAN doit être vérifié par une autre personne que celle qui l'a saisi ;
- seuls le finance manager et l'owner créent les lots de paiement.

### 3.2 Rapprochement bancaire
| Règle | Confiance | Effet |
|---|---|---|
| Référence end-to-end d'un lot de paiement et montant | 100 % | Comptabilisé automatiquement |
| Numéro de facture client `CS…` et montant exact | 99 % | Comptabilisé automatiquement |
| Numéro de facture fournisseur et montant | 97 % | Comptabilisé automatiquement |
| IBAN du fournisseur et montant (prélèvement) | 96 % | Comptabilisé automatiquement |
| Nom du marchand et montant exact (carte) | 95 % | Comptabilisé automatiquement |
| Montant et nom de l'établissement, sans référence | 70-85 % | Proposé, à confirmer |
| Numéro trouvé mais montant différent (paiement partiel) | 60 % | Proposé, à confirmer |
| Rien | 0 % | File « non rapproché » (ex. achat sans facture, reversement des stores) |

## 4. Automatisations et gains attendus
| Tâche | Aujourd'hui | Avec l'ERP | Mesuré dans le POC |
|---|---|---|---|
| Saisie d'une facture fournisseur | Manuelle | UBL : aucune saisie ; PDF : lecture IA puis vérification | Taux de factures sans intervention humaine (tableau de bord) |
| Imputation compte, centre de coût et TVA | Comptable, a posteriori | Valeurs par défaut du fournisseur et du contrat | 100 % des factures UBL des fournisseurs connus |
| Détection des doublons | Aucune | Même numéro (normalisé), ou même montant à 7 jours | Démo : facture KPN reçue deux fois |
| Fraude au changement d'IBAN | Aucune protection | Paiements gelés jusqu'à vérification par une autre personne | Démo : Groeiburo |
| Dépassement de budget ou hausse de prix | Découvert en fin d'année | Bloqué ou signalé à réception | Démo : Van Dijk (budget), Vercel (+31 %) |
| Paiement | Virements un par un | Un fichier SEPA par lot | Démo |
| Encaissement des factures de service | Case « payé » cochée à la main | Rapprochement automatique | ~90 % des lignes bancaires de la démo |
| TVA autoliquidée (fournisseurs hors NL) | Calcul manuel | Écriture automatique 4a/4b et 5b | Brouillon de déclaration |

## 5. Architecture du POC
- **Application autonome**, dépôt `caredin_erp`. Même pile que CaredIn pour que l'équipe s'y retrouve : Next.js 15, React 19, TypeScript.
- **Base de données SQLite embarquée** (`node:sqlite`, aucune dépendance native). Le SQL reste portable vers PostgreSQL.
- **Règles métier pures** dans `lib/domain/` (contrôles, rapprochement, approbation, TVA, SEPA, CAMT, UBL, relances), testées unitairement.
- **Services** dans `lib/services/` : orchestration, transactions, écritures, piste d'audit.
- **Lecture des PDF** par Claude via le SDK Anthropic, sortie structurée validée par schéma. La lecture est optionnelle : sans clé, l'écran l'indique et propose la saisie ou l'UBL. Le texte extrait passe ensuite par les mêmes contrôles qu'une facture UBL.
- **Intégration avec CaredIn sans toucher à la plateforme :** imports CSV des factures de service et des factures des professionnels, export CSV du statut « payé ». Le contrat d'interface est dans [03-interface-caredin.md](03-interface-caredin.md).

## 6. Construire ou acheter ?
Le POC sert à **valider le processus et les règles** avec l'équipe, pas à remplacer un logiciel comptable. Pour la mise en production, trois options :

| Option | Pour | Contre | Quand |
|---|---|---|---|
| **A. Logiciel comptable du marché seul** (Moneybird, Exact Online) avec son module d'achats | Comptabilité et TVA maintenues par l'éditeur ; compatible avec l'expert-comptable | Ne connaît ni les factures de service de la plateforme ni les règles CaredIn ; circuit d'approbation limité selon l'offre | Très petit volume d'achats |
| **B. Hub ERP CaredIn + logiciel comptable** *(recommandé)* | Le hub garde ce qui est propre à CaredIn : créances de la plateforme, suivi des professionnels, règles d'approbation, rapprochement. Le logiciel comptable garde le grand livre légal et la TVA. | Un connecteur à maintenir | Dès que les factures de service et les achats augmentent |
| **C. ERP complet** (Odoo, Dynamics 365 BC) | Tout en un | Surdimensionné, coût de paramétrage, ne connaît pas non plus la plateforme | Plusieurs entités, stocks, paie |

**Recommandation : option B.** On garde le hub (ce POC industrialisé) pour l'opérationnel, et on envoie les écritures et les factures validées vers Moneybird, puis Exact Online quand une équipe finance existe. Les règles métier de `lib/domain/` sont indépendantes de la base et de l'interface, donc réutilisables telles quelles.

## 7. Feuille de route

| Étape | Contenu | Durée indicative |
|---|---|---|
| **0. POC (ce dépôt)** | Processus complet sur données de démonstration ; validation des règles avec l'équipe | Fait |
| **1. Pilote** | Vrais fournisseurs et vrais relevés ING (export CAMT manuel) ; import des factures de service ; comparaison avec le pointage manuel pendant 1 mois | 3-4 semaines |
| **2. MVP production** | PostgreSQL managé (UE) ; authentification (SSO Microsoft Entra, déjà utilisé par CaredIn) ; boîte e-mail factures@ ; réception Peppol via un point d'accès ; connecteur Moneybird ou Exact ; sauvegardes ; journal d'audit inaltérable | 6-8 semaines |
| **3. Intégration plateforme** | API lecture seule côté CaredIn à la place des CSV ; statut « payé » renvoyé automatiquement à `/admin/debiteuren` ; corrections des anomalies A1-A10 côté plateforme | 3-4 semaines |
| **4. Extensions** | Avoirs ; e-facturation Peppol sortante pour les factures de service ; rapprochement des reversements Apple/Google ; flux bancaire PSD2 quotidien ; prévision de trésorerie | selon priorités |

## 8. Limites connues du POC
- Pas d'authentification : un sélecteur de rôle sert à la démonstration de la séparation des tâches.
- Pas d'envoi d'e-mail : les relances sont enregistrées, pas envoyées.
- Pas d'avoir ni de paiement partiel fin (un paiement partiel est comptabilisé, la facture reste ouverte).
- Une seule devise (EUR), une seule entité, un seul compte bancaire.
- La TVA est un brouillon pour l'expert-comptable, pas une déclaration déposée.
- Les noms de fournisseurs reflètent les services que CaredIn utilise ; tous les montants, numéros, IBAN et établissements sont fictifs.
