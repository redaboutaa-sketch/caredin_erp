# Scénario de démonstration (15 minutes)

Lancer l'application (voir le [README](../README.md)), puis ouvrir http://localhost:3100. Les données de démonstration sont créées au premier lancement, avec des dates relatives à aujourd'hui. Pour repartir de zéro : `npm run reset`, puis relancer.

Le sélecteur **Working as**, en bas à gauche, change d'utilisateur. Il sert à montrer la séparation des tâches.

| Personne | Rôle |
|---|---|
| Sanne de Vries | Comptable fournisseurs (saisie) |
| Daan Jansen | Budget owner Platform & IT |
| Noor Bakker | Budget owner Sales & Marketing |
| Bram Peters | Budget owner Operations et General & Admin |
| Femke Visser | Finance manager |
| Directie | Owner |

## 1. Le tableau de bord (2 min)
- Montrer les **dettes ouvertes**, le **taux de factures sans intervention** (abonnements SaaS rapprochés de leur contrat) et le **délai de traitement**.
- Montrer les **créances** et le **DSO** des factures de service.
- Montrer la part des **lignes bancaires comptabilisées sans intervention**.
- Montrer la file **« Exceptions to resolve »**. Chaque ligne dit quel contrôle a échoué.

## 2. Les quatre exceptions (4 min)
Depuis *Invoice inbox → Exceptions* :
1. **KPN, facture reçue deux fois** (par e-mail en PDF, puis sur le portail). Contrôle « doublon » malgré un numéro écrit autrement. Action : *Reject → duplicate*.
2. **Groeiburo : l'IBAN a changé il y a 4 jours** (scénario classique de fraude au faux fournisseur).
   - Aller dans *Suppliers*. En tant que Sanne, *verify* est refusé, car c'est elle qui a saisi le changement.
   - Passer en Femke et cliquer *I called the supplier: verify*. La facture repart en approbation chez Noor.
3. **Van Dijk Software dépasse le budget du bon de commande** (14 000 €). Le contrôle bloque la facture. Deux options : la refuser, ou créer un bon de commande complémentaire (*Purchase orders*) puis le choisir dans la section *Coding* de la facture.
4. **Drukkerij Noord, fournisseur inconnu** saisi à la main. Créer le fournisseur (*Suppliers → New supplier*), puis le choisir dans la section *Coding* de la facture avec un compte et un centre de coût. Le nouvel IBAN doit ensuite être vérifié par une deuxième personne avant tout paiement.

Montrer aussi la facture **Vercel à +31 %** (*Awaiting approval*). L'écart de prix par rapport au contrat ne bloque pas la facture, mais il ajoute le finance manager au circuit.

## 3. Une facture du début à la fin (5 min)
1. En tant que **Sanne** : *Invoice inbox → Upload*, puis le fichier `samples/meijer-advies.xml` (UBL Peppol). L'écran de la facture s'ouvre :
   - 8 contrôles au vert ;
   - imputation automatique sur 4300 / GA / 21 % ;
   - circuit : Budget owner.
   - Sanne ne peut pas approuver, car c'est elle qui a saisi la facture.
2. Passer en **Bram** et cliquer *Approve*. L'écriture comptable apparaît.
3. Passer en **Femke**, aller dans *Payment runs*, horizon de 60 jours : la proposition reprend les factures approuvées payables par virement. Cliquer *Create payment run*, puis télécharger le **pain.001**, le fichier qu'on charge dans ING.
4. Aller dans *Bank reconciliation* et cliquer **Generate and import today's statement** (la banque est simulée). Les virements sont rapprochés par leur référence end-to-end, les cartes et prélèvements par fournisseur et montant, et un paiement client avec son numéro CS. Le lot de paiement passe à *Paid & reconciled*.
5. Montrer ce qui reste à revoir :
   - un **paiement client sans référence**, proposé à 85 % : *Confirm* ;
   - un **paiement partiel** ;
   - un **achat bol.com sans facture** : il manque le justificatif ;
   - le **reversement Google Play** des crédits : cas relevé dans l'audit, rien ne permet aujourd'hui de le rapprocher.

## 4. Créances et professionnels (2 min)
- **Receivables** : les relances suivent exactement les règles de la plateforme (`lib/debiteuren.ts`). Une facture est arrivée à *Decide on collection*, avec les frais légaux calculés. Montrer *Export paid status for the platform*, le fichier qui remplace le bouton manuel de `/admin/debiteuren`.
- **Professionals' invoices** : retards de paiement par établissement et akkoords en attente. C'est une vue en lecture seule, car CaredIn n'encaisse jamais cet argent.

## 5. Comptabilité (2 min)
- *Ledger & VAT* : la balance est équilibrée.
- Le brouillon de **déclaration de TVA** montre l'autoliquidation des fournisseurs étrangers (4a hors UE, 4b UE), déduite en 5b, et la TVA collectée sur les factures de service (1a).
- *Audit trail* : chaque action humaine et automatique, horodatée.
