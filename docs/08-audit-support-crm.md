# Audit de la maquette « Caredin Support CRM » et intégration dans CaredIn et le Finance Hub

**Objet.** L'équipe CaredIn a produit une maquette de gestion de la relation client. Ce document l'audite et propose comment l'intégrer (1) dans la plateforme CaredIn et (2) dans l'ERP « CaredIn Finance Hub » (ce dépôt).

**Sources et limites.**

- Maquette : copie de l'artifact « Caredin Support CRM », lue intégralement (un fichier HTML de 1 889 lignes).
- Plateforme CaredIn : lectures faites au commit `578a9df` (5 déc. 2026). **L'accès en lecture au dépôt n'est plus disponible depuis** ; tout ce qui concerne le code de la plateforme est donc marqué *à revérifier* quand il n'a pas pu être recontrôlé.
- Finance Hub : état du dépôt à `main`, spécification d'intégration `docs/05`.
- Aucune modification n'a été faite dans le dépôt CaredIn.

---

## 1. Conclusion en une page

1. **Ce n'est pas un CRM commercial, c'est un centre de support** (helpdesk omnicanal) avec, autour, quatre briques métier : fiche client, litiges, contrôles, liste d'améliorations. Le CRM commercial existant de la plateforme (`Relatie` / `Contactmoment`) n'est pas couvert et reste à part.
2. **La maquette est un cahier des charges exécutable, pas un début de produit.** Tout tourne dans le navigateur sur des données fictives, sans serveur, sans authentification, sans persistance. Elle le dit elle-même (« reference prototype for the IT team »). Sa valeur est dans les règles qu'elle fixe, et elles sont bonnes.
3. **Recommandation : architecture hybride**, celle que l'équipe esquisse déjà dans l'onglet « To decide together » :
   - **acheter** la boîte de réception omnicanale (WhatsApp, téléphone, e-mail, formulaire, réseaux sociaux, SLA, réponses types, satisfaction, pages d'aide) ;
   - **construire dans la plateforme CaredIn** ce qui dépend de ses données : API de contexte (fiche client, shift), boutons d'action, signaux, litiges ;
   - **ne rien mettre du support dans l'ERP**, sauf un lien finance étroit et en lecture (chapitre 5).
4. **Le vrai chantier est côté plateforme, pas côté écran.** La maquette suppose 11 signaux sortants et 9 boutons entrants. Au dernier relevé, la plateforme n'émettait que deux webhooks (`shift.applied`, `shift.filled`) et lisait la boîte support une fois par jour. Sans les signaux, « le système est aveugle » (formule de la maquette).
5. **Mutualiser avec l'intégration ERP.** La boîte d'envoi d'événements (`IntegrationEvent`) et la clé d'intégration à périmètre (`IntegrationKey`) spécifiées dans `docs/05` servent aussi au support. Un seul mécanisme, deux abonnés. C'est l'économie principale.
6. **Quatre points à trancher avant de construire** : le tarif de service (3 € par shift dans la maquette, 3 € par heure + TVA dans le code relevé), l'indicateur d'indépendance (profilage), l'astreinte de la ligne urgente sur une seule personne, et l'outil acheté (à valider par un essai sur les règles bloquantes).

---

## 2. Ce que contient la maquette

### 2.1 Nature technique

| Point | Constat |
|---|---|
| Forme | Un seul fichier HTML, JavaScript sans dépendance, état en mémoire (`S`), rechargé = remis à zéro |
| Données | Fictives : 8 freelances, 3 institutions, 10 shifts, 20 questions, 12 semaines d'historique générées |
| Sécurité | Aucune : le rôle se choisit dans un menu déroulant, les permissions sont vérifiées côté navigateur |
| Canaux | Simulés par un tiroir « Demo controls » ; rien n'est envoyé |
| Réutilisable tel quel | Les règles (horloge SLA, feu tricolore, contrôle de langage, règle documents), les textes, le modèle de données implicite |
| Non réutilisable | Le code d'interface comme base de production (pas de serveur, pas de droits réels, pas de tests) |

### 2.2 Écrans

| Menu | Fonction | Dépend de |
|---|---|---|
| Today | Tuiles par urgence, files de travail, 5 premières questions, derniers signaux | Tout |
| 1 Inbox | Dossiers dynamiques (urgence, statut, canal, demandeur, sujet), tri « rouge d'abord », fusion de doublons | Outil de support |
| 2 Question | Fil multicanal, fiche client, shift concerné, boutons vers l'app, note interne, transfert à l'IT, sujet obligatoire à la clôture | Outil + plateforme |
| 3 Customers | Fiche freelance (inscription, contrôles, indicateur) et fiche institution (contacts, factures 3 €, flexpool) | Plateforme |
| 4 Shifts | Recherche par shift, les deux parties, contact sur site, message aux deux parties | Plateforme |
| 5 Disputes | Absences et désaccords d'heures : constat, réponses des deux parties, preuves horodatées, décision de CaredIn | Plateforme |
| 6 Checks | KvK, BIG, photo : file d'attente, lien vers l'admin, « prévenir le client » | Plateforme (admin) |
| 7 Replies & help | 20 réponses types en deux tons, pages d'aide, verrou « fonction pas encore en ligne » | Outil de support |
| 8 Dashboard | Reçu/résolu, délai médian, à l'heure, satisfaction, questions pour 100 shifts, entonnoir d'inscription, motifs d'annulation, sources | Outil + plateforme |
| 9 Improvement list | Idées et bugs issus des questions, envoi à l'IT, « prévenir tous ceux qui ont demandé » | Outil + gestion des tâches IT |
| 10 Settings | Horaires, règles du feu tricolore, sujets, canaux, rôles, journal, vie privée | Outil de support |
| Signals / Safety / Blueprint | Signaux de l'app, liste restreinte sécurité-fraude, cahier des charges pour l'IT | — |

### 2.3 Règles métier fixées par la maquette

- **Feu tricolore** : rouge 30 min, orange 2 h ouvrées, vert 4 h ouvrées, gris 1 semaine. Rouge automatique si le shift commence dans les 24 h, si l'appelant choisit l'option 9, ou si le sujet est sécurité/fraude.
- **Horloge** : ne tourne que pendant les heures d'ouverture (lun–ven 08:30–17:30), le rouge pendant la ligne urgente (7 j/7, 06:30–23:30), le gris en temps calendaire ; elle s'arrête en « attente client » et « attente IT » et repart à zéro à chaque réponse.
- **Alerte téléphone** au responsable dès qu'une question passe au rouge ; hors horaires, seulement si un shift commence dans les 12 h.
- **Contrôle de langage bloquant** sur tout texte sortant : pas de « DBA-proof », pas de garantie, pas de « on s'en occupe », pas de conseil tarifaire, pas de date promise, pas de promesse d'assurance, pas de choix d'un freelance, pas de recouvrement, pas de mention de l'indicateur.
- **Règle documents** : pièce d'identité, VOG, BIG, BSN reçus par WhatsApp, e-mail ou réseaux sont supprimés automatiquement, avec envoi du lien de dépôt sécurisé.
- **Boutons volontairement absents** : affecter un freelance, modifier ou conseiller un tarif, encaisser un paiement (Wet DBA).
- **IA** : brouillon seulement, jamais d'envoi ; interdite sur Wet DBA, argent, litiges, sécurité.
- **Rôles** : responsable support, admin IT (données personnelles masquées par défaut, affichage journalisé), futur agent, IA. Blocage de compte sur demande du support et approbation de l'IT (quatre yeux).
- **Journal** : qui a consulté quelle fiche, utilisé quel bouton, exporté quoi.

Ces règles sont cohérentes avec l'audit juridique déjà fait (`docs/01`, `docs/06`) : CaredIn ne touche pas à l'argent des professionnels, ne choisit pas, ne conseille pas de tarif.

---

## 3. Points forts et faiblesses de la maquette

**Points forts**

- Le périmètre est juste : le support est le lieu où le risque Wet DBA se matérialise (une phrase malheureuse suffit), et la maquette le traite par construction (boutons absents, contrôle de langage, IA bridée).
- La minimisation des données est pensée d'emblée : statut des contrôles sans les documents, aucune donnée patient, aucun motif médical, enregistrement d'appels désactivé.
- Le lien question ↔ shift ↔ autre partie est la bonne idée centrale : c'est ce qui rend l'urgence calculable.
- Le plan en trois phases est réaliste dans son ordre.

**Faiblesses et points à corriger**

| # | Constat | Conséquence | Correction proposée |
|---|---|---|---|
| F1 | Rôles nommés d'après des personnes (« Rutger », « Nikolay ») et alerte rouge sur un seul téléphone, 7 j/7 de 06:30 à 23:30 | Point de défaillance unique ; astreinte non tenable et à cadrer en droit du travail | Rôles génériques, rotation d'astreinte, suppléant obligatoire, escalade si pas d'accusé en 10 min |
| F2 | Le contrôle de langage est une liste d'expressions régulières (NL/EN) | Contournable par une reformulation ; faux positifs (voir F3) | Le garder comme premier filtre ; ajouter une relecture juridique des 20 réponses types, qui couvrent l'essentiel du volume |
| F3 | La règle « we will collect/chase the payment » bloque aussi les messages sur les **propres** factures de service de CaredIn | Le support ne peut pas écrire à une institution au sujet d'une relance légitime | Distinguer facture du professionnel (interdit) et facture de service CaredIn (autorisé) |
| F4 | Détection du BSN par « 9 chiffres consécutifs » | Supprime aussi des numéros KvK partiels, références, téléphones sans espaces | Appliquer le contrôle de clé du BSN (elfproef) avant de masquer |
| F5 | Horaires calculés dans le fuseau du navigateur, sans jours fériés | SLA faux le 25 décembre ou pour un agent à l'étranger | Calcul côté serveur en `Europe/Amsterdam`, calendrier de jours fériés |
| F6 | Les factures des freelances portent un statut « Paid » | La plateforme ne voit pas les paiements entre institution et professionnel (CaredIn n'encaisse pas) ; d'où vient l'information ? | Afficher « envoyée » uniquement, ou « payée selon l'institution » si celle-ci le déclare |
| F7 | « 3 € par shift », facture `C3-2026-10-018`, sans TVA | Diverge du code relevé : `ServiceFactuur` numérotée `CS2026-xxxx`, 3 € **par heure** + 21 % TVA | À trancher (question D1). Une réponse type fausse sur le prix partirait en masse |
| F8 | Numéro de facture freelance global (`INV-8841`) | La loi impose une série continue par professionnel (art. 35a Wet OB) ; la plateforme fait déjà ainsi | Donnée de démo à aligner, sans impact de conception |
| F9 | Durée de conservation (24 mois), règle d'annulation tardive, marche à suivre après incident : « le juriste décidera » | Bloquant pour la mise en production, pas pour la construction | Les inscrire comme prérequis de mise en service |
| F10 | « Voir l'app comme l'utilisateur » | Fonction lourde (session en lecture seule, bornée, visible du client) | Phase 3 ; en attendant, l'API de contexte suffit |

---

## 4. Intégration dans la plateforme CaredIn

### 4.1 Écart entre ce que la maquette suppose et l'existant

*Existant relevé au commit `578a9df`, à revérifier.*

| La maquette suppose | Existant relevé | Écart |
|---|---|---|
| E-mail support traité en minutes | `scripts/check-support-inbox.mjs` lit la boîte **une fois par jour** et crée des tickets GitHub | Incompatible avec un SLA de 30 min ; à remplacer par l'arrivée directe dans l'outil de support |
| Chat in-app avec contexte (écran, shift, version) | Modèles `ChatConversation` / `ChatMessage` | Le chat existe ; il faut le router vers l'outil et y joindre le contexte signé |
| 11 signaux sortants | Webhooks HMAC (`lib/webhook.ts`), **2 événements réellement émis** | Écart majeur : 9 types à ajouter (tableau 4.3) |
| 9 boutons vers l'app | API `/api/v1` par clé employeur (`lib/apiAuth.ts`) : orientée client, pas opérateur | API interne « support » à créer |
| Litiges avec décision CaredIn | Non relevé comme module distinct | À construire dans l'admin |
| Journal « qui a vu quoi » | Non relevé | À construire (exigence RGPD de la maquette) |
| Consentement WhatsApp daté, motif d'annulation choisi dans une liste, étape d'inscription bloquée, source d'acquisition | Non relevés | Nouveaux champs |
| Indicateur d'indépendance | Non relevé | Nouveau calcul, sensible (voir 6) |
| CRM commercial | `Relatie` / `Contactmoment` | Hors périmètre de la maquette ; à relier par l'identifiant d'institution |

### 4.2 Architecture cible

```
 Canaux                    Outil de support (acheté)          Plateforme CaredIn (construit)
 ───────                   ──────────────────────────          ───────────────────────────────
 Chat in-app ───────┐      Boîte unique, SLA, feu              API contexte   GET /api/internal/support/...
 WhatsApp ──────────┤      tricolore, réponses types,   ◄────  (qui, shift, contrôles, inscription,
 Téléphone ─────────┼────► satisfaction, pages d'aide          résumé factures)
 E-mail ────────────┤      Panneau latéral « CaredIn »  ────►  API actions    POST /api/internal/support/actions/...
 Formulaire ────────┤      Contrôle de langage                 (lien de connexion, liste des manques,
 Réseaux sociaux ───┘      Règle documents                     rappel d'heures, lien de dépôt, litige)
                                    ▲                          Litiges, contrôles (admin existant)
                                    │  signaux                 Boîte d'envoi IntegrationEvent
                                    └──────────────────────────  ├─► abonné « support »
                                                                 └─► abonné « Finance Hub » (docs/05)
```

Répartition :

| Brique | Où | Pourquoi |
|---|---|---|
| Boîte omnicanale, SLA, macros, satisfaction, base d'aide, statistiques de support | Acheté | Connecteurs WhatsApp/téléphonie/Meta/LinkedIn coûteux à maintenir ; aucun avantage à les réécrire |
| Fiche client, shift, contrôles, inscription | Plateforme, exposés par API | Les données y sont déjà ; les copier créerait un second fichier de personnes |
| Boutons d'action | Plateforme | Chaque action doit passer par les règles et le journal de la plateforme |
| Litiges | Plateforme (admin) | Décision opposable, à conserver au dossier ; ne doit pas dépendre d'un fournisseur |
| Liste d'améliorations | Outil de support ↔ gestionnaire de tâches IT | Lien bidirectionnel simple |
| Entonnoir d'inscription, motifs d'annulation, questions pour 100 shifts | Plateforme data (étude d'architecture) | Croisement support × activité |

### 4.3 Signaux : étendre la boîte d'envoi de `docs/05`

`docs/05` §8 spécifie déjà la table `IntegrationEvent` (boîte d'envoi transactionnelle, livraison signée `t=…,v1=HMAC`, rejeu). Il suffit d'y ajouter des types et un second abonné.

| Signal de la maquette | Type d'événement proposé | Où l'émettre | Aussi utile au Finance Hub |
|---|---|---|---|
| Inscription | `account.created` | Création de compte | Non |
| Inscription bloquée | `onboarding.stalled` | Tâche planifiée (48 h sans activité) | Non |
| Contrôle en attente / rejeté | `check.pending`, `check.rejected`, `check.approved` | Admin, revue manuelle | Non |
| Enregistrement expirant | `registration.expiring` | Tâche planifiée | Non |
| Shift publié / accepté | `shift.posted`, `shift.filled` (existe) | Existant | Non |
| Shift annulé | `shift.cancelled` (auteur, heures avant début, motif) | Annulation | Non |
| Personne n'a pointé | `shift.no_checkin` | **Nouvelle** tâche planifiée, début + 30 min | Non |
| Remplacement demandé | `replacement.requested`, `replacement.filled` | Flux de remplacement | Non |
| Heures soumises / J5 / J7 | `declaration.submitted`, `.reminded`, `.auto_approved` | Flux d'heures | **Oui** (déclenche la facture) |
| Facture envoyée, facture de service impayée | `invoice.issued`, `service_invoice.overdue` | Facturation / relances | **Oui** (déjà dans `docs/05`) |
| Indicateur d'indépendance | `independence.changed` | Tâche planifiée | Non |

Règle de confidentialité : l'événement porte des identifiants et des statuts, jamais de contenu de message ni de document.

### 4.4 API interne de support

Même modèle d'authentification que `IntegrationKey` (`docs/05` §4), avec des périmètres distincts : `support:read`, `support:act`. Chaque appel est journalisé avec l'identité de l'agent transmise par l'outil.

- **Résolution d'identité** : par e-mail, numéro de téléphone, ou jeton de session du chat → compte, type, institution.
- **Contexte** : fiche (sans documents), shifts liés, statut des contrôles, étape d'inscription et liste des manques, résumé des factures.
- **Actions** : nouveau lien de connexion ; envoi de la liste des manques ; rappel d'heures à l'institution ; lien de dépôt sécurisé ; ouverture d'un litige ; demande de blocage (en attente d'approbation).
- **Absent par conception** : affectation, tarif, encaissement.

### 4.5 Ce qu'il faut valider chez le fournisseur avant d'acheter

Quatre règles de la maquette ne sont pas des fonctions courantes d'un outil de support. À tester sur un essai réel avant de signer :

1. Contrôle **bloquant** avant envoi (le message ne part pas tant que le filtre échoue).
2. **Suppression automatique** d'une pièce jointe entrante, y compris chez le fournisseur.
3. SLA avec **deux calendriers** (ouverture, ligne urgente), pause en attente, remise à zéro à la réponse.
4. **File restreinte** invisible dans la recherche, les exports et pour l'IA.

S'y ajoutent les exigences contractuelles : hébergement dans l'UE, accord de sous-traitance, réponse au référentiel NEN 7510, opérateur WhatsApp officiel. Si le point 1 ou 2 est impossible, deux issues : un service intermédiaire entre l'outil et les canaux, ou construire la boîte dans l'admin (option plus coûteuse, à ne retenir qu'en dernier recours).

---

## 5. Intégration dans le Finance Hub (ERP)

### 5.1 Principe

Le support ne vit pas dans l'ERP. L'ERP ne stocke ni conversations ni données de contact au-delà de ce qu'il a déjà. Le lien se limite aux questions d'argent, qui représentent une part stable du volume dans la maquette (sujet « Invoice » : orange, IA interdite).

### 5.2 Les quatre liens utiles

| # | Lien | Sens | Cas de la maquette | Travail dans ce dépôt |
|---|---|---|---|---|
| L1 | **Panneau finance en lecture** dans la fiche institution : factures de service, échéance, date de paiement rapprochée, étape de relance, détail par ligne | ERP → support | Question #1044 : « facture pour 41 shifts, nous en comptons 39, envoyez le détail » | Route de lecture `GET /api/support/accounts/{employerId}/finance` (nouvelle) |
| L2 | **Suspension de relance** tant qu'une question « Invoice » est ouverte sur la facture | Support → ERP | Éviter qu'un rappel automatique parte pendant que l'institution conteste | Champ `dunningHold` (référence du ticket, date de fin) dans `lib/domain/dunning.ts` ; route `POST/DELETE` |
| L3 | **Signaux finance** : facture de service échue, paiement reçu, avoir émis | ERP → support | Signal « €3 invoice unpaid » ; fermer la question quand le paiement est rapproché | Publier vers l'abonné support les événements déjà calculés (`lib/services/ar`, `bank`) |
| L4 | **Demande d'avoir** née d'une question ou d'une décision de litige | Support → ERP | Litige d'heures tranché en faveur de l'institution | La demande entre dans le circuit d'approbation existant ; le support demande, la finance approuve (séparation des tâches) |

### 5.3 Qui détient la vérité

| Donnée | Source | Remarque |
|---|---|---|
| Facture de service émise, lignes | Plateforme | L'ERP la reçoit (`docs/05` §6.2) |
| Paiement reçu | **Finance Hub** (rapprochement bancaire CAMT.053) | Réécrit vers la plateforme (`docs/05` §7.1) ; le support lit l'ERP ou la plateforme, jamais sa propre copie |
| Étape de relance | Aujourd'hui `lib/debiteuren.ts` (plateforme), demain Finance Hub | Une seule source à la fois : basculer à la phase B, pas avant |
| Facture du professionnel | Plateforme (émission) | Statut de paiement inconnu de CaredIn (F6) |
| Facture mensuelle UBL (`docs/06`) | Plateforme / Finance Hub | Le support renvoie vers le document, il ne le recalcule pas |
| Ticket | Outil de support | L'ERP ne garde que la référence et l'état de la suspension |

### 5.4 Clés communes

Identifiant d'institution (`employerId`), numéro KvK, numéro de facture, identifiant de shift. Aucun rapprochement par nom ou par adresse e-mail.

### 5.5 Garde-fous

- Le panneau finance est en lecture seule ; aucun bouton d'encaissement, conformément à la maquette.
- Une suspension de relance expire d'elle-même (14 jours par défaut) pour ne pas geler une créance par oubli.
- Chaque lecture par le support est journalisée dans le journal d'audit de l'ERP (`lib/services/audit`).

---

## 6. Conformité

| Sujet | Appréciation | À faire |
|---|---|---|
| RGPD, minimisation | Bien traité dans la maquette | Analyse d'impact (AIPD) avant mise en service : nouveau traitement, données de professionnels de santé, téléphonie |
| Sous-traitants | Hébergement UE exigé par la maquette | Accords de sous-traitance (outil, WhatsApp, téléphonie, transcription de messagerie vocale) ; registre des traitements |
| Messagerie vocale transcrite | Traitement automatisé de la voix par un tiers | Fournisseur UE, pas de réutilisation pour l'entraînement, mention dans l'annonce d'accueil |
| **Indicateur d'indépendance** | Profilage d'un professionnel, « interne uniquement » | Finalité à écrire (prévention du risque de requalification), base légale, information du professionnel, aucune décision automatisée sur cette base. Recoupe la directive sur le travail via plateforme (transparence des systèmes automatisés). **Avis du juriste requis** |
| Blocage de compte | Quatre yeux prévu | Motivation écrite, notification et voie de recours pour le professionnel |
| IA (brouillons) | Humain dans la boucle, sujets exclus | Règlement IA : si un jour l'IA répond seule (phase 3), l'interlocuteur doit en être informé |
| Droit d'accès | Journal prévu | Procédure d'export par personne couvrant l'outil de support et la plateforme |
| Conservation | Valeur provisoire (24 mois) | Décision du juriste ; les litiges et leurs décisions suivent le dossier (durée plus longue) |
| Wet DBA | Garde-fous par construction | Relecture juridique des réponses types 15 et 16 et de la page d'aide « What Caredin does and does not do » |

---

## 7. Feuille de route

Alignée sur les trois phases de la maquette et sur les phases A/B/C de `docs/05`.

| Phase | Plateforme CaredIn | Outil de support | Finance Hub |
|---|---|---|---|
| **0 — Décisions** (2 à 3 semaines) | Trancher D1 à D6 | Essai de 2 outils sur les 4 règles bloquantes (4.5) | — |
| **1 — Rien ne se perd** | Boîte d'envoi + `shift.cancelled`, `shift.no_checkin`, `onboarding.stalled` ; API contexte (lecture) ; contexte signé du chat | Boîte, e-mail, WhatsApp, téléphone, formulaire ; feu tricolore ; 20 réponses ; règle documents ; rôles | — |
| **2 — Résoudre plus vite** | API actions ; litiges ; autres signaux ; journal « qui a vu quoi » | Panneau latéral ; réseaux sociaux ; pages d'aide ; brouillons IA ; tableau de bord | L1 panneau finance, L3 signaux (avec la phase B de `docs/05`) |
| **3 — Travailler mieux** | « Mes questions » dans l'app ; voir l'app comme l'utilisateur | Second agent ; réponses IA autonomes après tests | L2 suspension de relance, L4 demande d'avoir |

Dépendance critique : la boîte d'envoi d'événements. La construire une fois, en phase 1, pour le support ; le Finance Hub s'y abonne ensuite sans travail supplémentaire côté plateforme.

---

## 8. Décisions à prendre

| # | Question | Proposition |
|---|---|---|
| D1 | Tarif de service : 3 € par shift (maquette) ou 3 € par heure + TVA (code relevé) ? | Vérifier les conditions générales et le code ; corriger la maquette et les réponses types 10 |
| D2 | Acheter ou construire la boîte ? | Acheter, sous réserve de l'essai 4.5 |
| D3 | Indicateur d'indépendance : le montrer au support ? | Oui si le juriste valide finalité et information ; sinon le retirer de la fiche |
| D4 | Astreinte de la ligne urgente | Rotation à deux personnes minimum avant d'annoncer 06:30–23:30 |
| D5 | Source unique des relances | Plateforme jusqu'à la phase B, Finance Hub ensuite |
| D6 | CRM commercial (`Relatie`) et support : un seul référentiel d'institutions ? | Oui : la fiche institution du support et le compte commercial partagent `employerId` |

S'y ajoutent les questions déjà listées par l'équipe dans la maquette (tarif minimum 38 € : bloquer ou avertir ; « % match » ; seuil de renfort ; fournisseur WhatsApp et téléphonie).

---

## 9. Travaux possibles dans ce dépôt

Sans toucher à la plateforme, le POC peut démontrer le lien finance :

1. Route de lecture « contexte finance » par institution (L1), avec le détail par ligne qui répond à la question #1044.
2. Suspension de relance avec référence de ticket et expiration (L2), visible dans l'écran *Receivables*.
3. Écran « Support signals » listant les événements que le Finance Hub publierait (L3).

Ces trois points tiennent sur les données de démonstration existantes.
