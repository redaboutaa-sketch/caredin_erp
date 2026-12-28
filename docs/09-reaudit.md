# Ré-audit de l'app CaredIn sur le code actuel

**Objet.** Reprendre les constats de décembre (`docs/01`, `docs/05`, `docs/06`, `docs/07`, `docs/08`) et les confronter au code actuel de l'app, avant de passer le Finance Hub en production et de construire le support.

**Sources et limites.**

- App : copie de lecture privée, **commit `0d906d55` du 26 décembre 2026, branche `main` uniquement**. L'app continue d'évoluer : tout constat ci-dessous vaut à cette date. Références au format `fichier:ligne` de cette copie.
- Constats de décembre : `docs/01` (commit `c4bd477`, 27 nov. 2026), `docs/05` et `docs/08` (commit `578a9df`, 5 déc. 2026).
- Lecture seule : aucune modification, aucun test lancé dans l'app. Côté Finance Hub, `npm test` a été lancé : 4 fichiers, 40 tests, tous passés.
- **Vérifié** = lu dans le code. **Déduit** = conclusion tirée d'une absence (recherche sans résultat) ou d'un commentaire ; c'est signalé à chaque fois. Rien n'a été observé en production (base, e-mails, écrans mobiles).
- Aucun extrait de code de l'app n'est recopié ici, seulement des noms et des emplacements.

---

## 1. Conclusion en une page

1. **Le circuit heures → approbation → facture a été refondu et tient mieux.** Une seule déclaration par mission, approuvée d'emblée ; approbation automatique à 7 jours ; contre-proposition d'heures par l'institution avec arbitrage CaredIn. Le délai « jusqu'à 14 jours » relevé en décembre a disparu.
2. **La facture groupée par période est devenue le chemin normal**, au rythme choisi par l'institution (2 semaines ou 1 mois). La note `docs/06` décrit un choix par le professionnel : **elle est dépassée**.
3. **Point d'arrêt Wet DBA nº 1 : le professionnel ne choisit plus sa fréquence de facturation.** C'est l'institution qui la fixe ; le professionnel ne peut contre-proposer que le *jour* de facture, pas le rythme. `docs/06` (point 6) disait que ce choix devait rester au professionnel. À faire valider par le juriste avant de construire dessus.
4. **Point d'arrêt Wet DBA nº 2 : l'app oriente désormais les tarifs.** Depuis le 16 décembre : aperçu de marché à l'institution, alertes de nouvelle mission envoyées seulement aux professionnels dont le tarif affiché est inférieur ou égal à l'offre, tarif minimum de 38 €. L'intention écrite du commit est de faire baisser le coût pour les institutions. L'app ne *fixe* pas le tarif, mais elle n'est plus neutre. Aucun de mes outils ne doit reprendre ou amplifier ces mécanismes.
5. **CaredIn observe les paiements sans encaisser : vérifié.** Suivi « payé / reçu / traité » déclaratif, QR SEPA vers l'IBAN du professionnel, aucun prestataire de paiement pour les missions.
6. **Les anomalies de facturation de décembre sont presque toutes encore ouvertes** (A1 à A8), et **A4 s'est aggravée** : la facture groupée étant le chemin normal, « payé » ne redescend toujours pas sur les déclarations, donc les totaux et l'UBD sont faux pour la majorité des cas.
7. **Rien de la spécification `docs/05` n'existe encore** : pas d'API finance, pas de clé d'intégration, pas de boîte d'envoi d'événements ; toujours deux types de webhook réellement émis. En revanche, des briques utiles au support sont apparues (chat par sujet avec dossier, litiges d'heures, signaux institution, no-show).
8. **Biométrie à l'enregistrement : construite avec soin (consentement explicite, repli manuel, durées de conservation), mais c'est une donnée de l'art. 9 RGPD.** Conséquence pour nous : ni le support ni la couche données ne doivent recevoir selfies ou empreintes faciales.
9. **L'app tourne maintenant sur Netlify, plus sur Vercel.** À intégrer dans les prompts (tâches planifiées, limite de 60 s) et dans le choix d'hébergement du Finance Hub.

---

## 2. Tableau de comparaison

### 2.1 Heures déclarées → approbation → facture

| Constat de décembre | État actuel (26 déc. 2026) | Preuve |
|---|---|---|
| Déclaration créée au check-out, validation par l'institution ; au pire 14 jours (soumise, puis auto-approbation à J+7) | **Résolu.** Une seule déclaration par mission, créée directement approuvée ; l'auto-approbation à 7 jours approuve check-out et déclaration dans la même transaction | `lib/checkout-finalize.ts:57-167` ; `app/api/cron/auto-approve/route.ts:22-90` ; `lib/urenverklaring-instelling.ts:34` |
| Pas de contre-proposition d'heures | **Nouveau.** L'institution peut ajuster les heures ; le professionnel accepte (ou silence 48 h) ou conteste ; CaredIn tranche le litige | `lib/urenverklaring-instelling.ts:1-16` ; `prisma/schema.prisma:1284-1298`, `:2280` ; routes `checkout/uren-reageren`, `cron/uren-bevestigen`, `admin/uren-geschil` |
| Litiges : « non trouvé dans l'app » (`docs/08`) | **Existe** pour les heures et le no-show (décision par un admin CaredIn) | `app/api/admin/uren-geschil/[applicationId]` ; `app/api/admin/noshow/[applicationId]` ; `app/api/cron/noshow-bevestigen` |
| Frais de plateforme : 3 € par heure | Inchangé : heures × tarif horaire de plateforme, figé sur la déclaration | `lib/checkout-finalize.ts:101-105` |
| L'accord (akkoord) du professionnel émet la facture | Inchangé sur le principe ; l'accord porte désormais surtout sur la facture groupée. Numéro et échéance attribués à l'accord, IBAN obligatoire, envoi à l'institution | `app/api/verzamelfacturen/[id]/akkoord/route.ts:63-112` |
| Accord par mission possible | Restreint : seulement si le profil est réglé « par mission » ; le message d'erreur renvoie encore à un réglage que le professionnel n'a plus | `app/api/declaraties/[id]/akkoord/route.ts:56-61` |

### 2.2 Rythme de facturation, jour de facture, facture de service

| Constat de décembre | État actuel | Preuve |
|---|---|---|
| Le professionnel choisit sa fréquence (`docs/06` point 6) | **Inversé.** L'institution choisit « toutes les 2 semaines » ou « par mois » ; le code dit explicitement que le professionnel ne choisit pas. Un ancien fichier dit encore le contraire (incohérence interne) | `lib/factuurdag.ts:3-13`, `:91` ; `app/api/profile/verzamelfactuur/route.ts:1-3`, `:27` ; contredit par `lib/zzp-factuurperiode.ts:5-6` |
| — | Période = celle où la mission a été **travaillée** ; blocs de 2 semaines lundi–dimanche, facture le mardi suivant ; prête 24 h avant ; les approbations tardives passent sur la facture suivante | `lib/factuurplanning.ts:1-20`, `:56-72`, `:103-124` |
| — | Jour de facture mensuel : 22 à 28 ou fin de mois (anciens choix 8–15 encore valides) ; le jour convenu l'emporte sur le jour proposé | `lib/factuurdag.ts:15-32`, `:65-73` |
| — | **Contre-proposition sur le jour de facture** par le professionnel à la candidature, reprise dans les contre-offres et figée à l'acceptation. *Déduit* : pas de contre-proposition possible sur le rythme lui-même (rien trouvé) | `app/api/shifts/[id]/apply/route.ts:339`, `:409` ; `app/api/shifts/[id]/applications/[appId]/route.ts:129`, `:160`, `:314`, `:338`, `:486-487` |
| — | Délai de paiement convenu par mission ; l'échéance de la facture groupée prend le plus long délai convenu | `prisma/schema.prisma:679`, `:1108` ; `lib/factuur-termijn.ts` |
| Regroupement mensuel proposé comme évolution (`docs/06`, prompt 4) | **Déjà construit** côté app : regroupement automatique des périodes closes, facture complétée jusqu'à l'envoi, pas d'envoi automatique (l'accord reste un acte du professionnel) ; « Facturer maintenant » existe | `lib/verzamelfactuur-bundelen.ts:20-195` ; `app/api/cron/verzamelfactuur-klaarmaken/route.ts` ; `app/api/profile/verzamelfactuur/nu/route.ts` |
| Facture de service par déclaration, ou par 4 semaines | Par période choisie par l'institution (2 ou 4 semaines, 4 par défaut) ; comptée dans la période où la mission devient facturable ; facture de transition au changement ; comptes de test exclus. Le commentaire du schéma dit que « 4 semaines » n'est plus proposé alors que le code le propose (incohérence interne) | `lib/service-factuur-periode.ts:22-29` ; `lib/serviceFactuurPeriode.ts:118-201` ; `lib/serviceFactuurGenereren.ts:126-128` ; `prisma/schema.prisma:667`, `:1819-1825` |

### 2.3 Suivi du paiement

| Constat de décembre | État actuel | Preuve |
|---|---|---|
| CaredIn n'encaisse pas le paiement du professionnel | **Vérifié, inchangé.** « Payé » est déclaré par l'institution ou le professionnel ; marquage en lot jusqu'à 500 factures ; QR SEPA vers le compte du professionnel. Stripe ne sert qu'à la vérification d'identité. *Déduit* : aucun autre prestataire de paiement (recherche sans résultat) | `app/api/verzamelfacturen/[id]/route.ts:111-149` ; `app/api/verzamelfacturen/bulk-betaald/route.ts` ; `lib/sepa-qr.ts:1-3` ; `app/api/stripe/webhook/route.ts:62-153` |
| — | **Nouveau : « reçu » et « traité ».** Le professionnel confirme la réception (annulable 30 s) ou signale un problème, ce qui ouvre une conversation avec l'institution | `app/api/verzamelfacturen/[id]/route.ts:54-108` |
| Relances au professionnel | Relances J-5, J+1, J+14, puis simple signal « recouvrement nécessaire » : CaredIn ne recouvre pas | `app/api/cron/declaratie-herinnering/route.ts:249-470` |
| Factures de service CaredIn : « payé » saisi à la main par un admin | **Inchangé.** C'est exactement ce que le Finance Hub doit remplacer | `app/api/admin/debiteuren/[id]/route.ts:27-31` ; `lib/debiteuren.ts` |
| — | *Point à éclaircir* : la prime de parrainage du professionnel est annoncée comme « réglée avec ton prochain versement », alors que CaredIn ne verse rien pour les missions ; je n'ai pas trouvé le code de ce règlement. Le crédit de 100 € aux institutions se déduit à la main | `app/api/cron/referral-beloning/route.ts:12-19`, `:126` |

### 2.4 Anomalies de l'audit de facturation (`docs/01` § 6.2)

| Anomalie de décembre | État actuel | Preuve |
|---|---|---|
| **A1** TVA recalculée à l'écran (× 1,21) dans le suivi des débiteurs | **Ouverte** | `app/admin/(beheer)/debiteuren/page.tsx:47` |
| **A2** Numéro de facture et échéance attribués au téléchargement, avant l'accord | **Ouverte**, et étendue à la facture groupée (l'institution peut aussi déclencher). Entre en conflit avec la nouvelle échéance convenue | `lib/factuurGenereren.ts:40-53` ; `lib/verzamelFactuurGenereren.ts:39-47` ; `app/api/verzamelfacturen/[id]/factuur/route.ts:36` |
| **A3** Date de facture = date de création, pas date d'émission | **Ouverte** | `lib/factuurGenereren.ts:67` ; `lib/verzamelFactuurGenereren.ts:63` |
| **A4** « Payé » sur la facture groupée ne redescend pas sur les déclarations | **Ouverte et aggravée** (chemin normal désormais). Les écrans financiers et l'UBD comptent les déclarations payées | `app/api/verzamelfacturen/[id]/route.ts:116-119` ; `bulk-betaald/route.ts:43-46` ; `app/api/employer/financieel/route.ts:80` ; `app/api/employer/ubd/route.ts:35` |
| **A5** Lignes modifiables après émission d'une facture groupée | **Ouverte** : le contrôle ne regarde que l'accord de la déclaration | `app/api/declaraties/[id]/regels/route.ts:14-25` |
| **A6** Deux méthodes de numérotation des factures de service | **Ouverte** : « nombre + 1 » d'un côté, « maximum + 1 avec reprise » de l'autre | `lib/serviceFactuurGenereren.ts:134-138` ; `lib/serviceFactuurPeriode.ts:48-55` |
| **A7** Factures envoyées à l'e-mail de connexion, pas à l'e-mail de facturation | **Ouverte pour les factures des professionnels** ; corrigée pour les factures de service | `lib/factuurVersturen.ts:26` ; `lib/verzamelFactuurVersturen.ts:24` ; `lib/serviceFactuurVersturen.ts:25` |
| **A8** Pas d'avoir (facture de crédit) | **Ouverte** (*déduit* : recherche sans résultat) | — |
| **A9** Références de l'institution manquantes | **Partiel** : adresse de facturation ajoutée (utilisée seulement sur la facture de service). Toujours ni nº de TVA, ni bon de commande, ni centre de coût (*déduit*) | `prisma/schema.prisma:645-648` ; `lib/serviceFactuurPeriode.ts:44-52` |
| **A10** Facture d'un professionnel non exonéré : pas de ligne de TVA | **Ouverte** (*lecture partielle du gabarit*) : total « hors TVA » sans montant de TVA | `lib/factuur.tsx:284-293` |
| Modèles sans date de modification ni référence de paiement | **Inchangé** : facture de service sans date de mise à jour, sans taux de TVA stocké, sans référence de paiement ; facture groupée sans date de mise à jour ; crédits sans montant en euros | `prisma/schema.prisma:1831-1872`, `:1880-1934`, `:2047-2063` |

### 2.5 API, clés, webhooks, chat, boîte support

| Constat de décembre | État actuel | Preuve |
|---|---|---|
| API `/api/v1` réservée aux institutions (missions, candidatures, feuilles de temps, professionnels) | **Inchangé** : 8 routes, clé par institution, hachée. Aucune route finance, aucune clé d'intégration à périmètre | `app/api/v1/*` ; `lib/apiAuth.ts:5-21` |
| Six types de webhook déclarés, deux émis | **Inchangé** : seuls `shift.applied` et `shift.filled` partent (3 appels). Signature sans horodatage, envoi synchrone, pas de reprise | `lib/webhook.ts:4-35` ; `apply/route.ts:440` ; `direct-book/route.ts:125` ; `applications/[appId]/route.ts:556` |
| Chat visiteur simple | **Enrichi** : choix d'un sujet puis d'un dossier (mission ou déclaration récente), accusé de réception, alerte e-mail aux admins. La conversation n'est toujours pas reliée par identifiant à l'utilisateur ou à la mission (texte libre) | `lib/klantenservice.ts` ; `app/api/chat/start/route.ts` ; `app/api/chat/dossiers/route.ts` |
| Boîte support lue une fois par jour | **Inchangé** : tâche quotidienne à 07:00 UTC | `.github/workflows/check-support-inbox.yml` |
| Hébergement Vercel | **Changé : Netlify.** Une fonction planifiée toutes les 5 minutes déclenche les tâches ; routes limitées à 60 s | `netlify/functions/geplande-taken.mts` ; `lib/geplande-taken.ts` |
| — | Briques nouvelles réutilisables par le support (repérées, pas lues en détail) : signaux institution, statut d'onboarding, annulations, check-in bloqué, surveillance DBA, score d'indépendance, journal d'audit | `lib/instelling-signalen.ts` ; `lib/onboarding-status.ts` ; `lib/annulering.ts` ; `lib/checkin-vastgelopen.ts` ; `lib/zelfstandigheidsscore*.ts` ; `lib/audit.ts` |

### 2.6 Trois nouveautés à risque

| Sujet | État actuel | Preuve | Lecture du risque |
|---|---|---|---|
| **Reconnaissance faciale au check-in** | Selfie comparé à la photo d'identité (à défaut, à la photo de profil validée). Traitement dans l'app elle-même, sans service tiers. Consentement explicite versionné, tracé dans le journal d'audit ; sans consentement, pas de check-in automatique mais un repli manuel où l'institution confirme l'identité. Seules des empreintes numériques (128 valeurs) sont gardées, effacées au retrait du consentement. Selfie conservé 90 jours, position 365 jours | `lib/livescan.ts:1-13` ; `lib/face-recognition.ts:1-16` ; `lib/biometrie-toestemming.ts:1-12` ; `lib/gezichtsreferentie.ts:1-32` ; `prisma/schema.prisma:266-281`, `:1244` ; `app/api/shifts/[id]/checkin/route.ts:148-180` ; `app/api/shifts/[id]/checkin-handmatig/route.ts` ; `lib/bewaartermijnen.ts` | Donnée biométrique (RGPD art. 9). Conception prudente, mais : le consentement doit être réellement libre (le repli manuel doit rester équivalent) ; une analyse d'impact (DPIA) est à vérifier hors code ; le selfie est stocké dans la base. **Pour nous : jamais de selfie ni d'empreinte dans le support, le Finance Hub ou la couche données.** |
| **Diplôme via DigiD / DUO** | Le professionnel se connecte lui-même à Mijn DUO avec DigiD et partage ses diplômes (protocole EMREX) ; le document signé est vérifié avec le certificat de DUO. L'app n'enregistre que : statut « vérifié », date, intitulé, établissement. *Déduit* : pas de BSN stocké (aucun champ dans le schéma). L'enregistrement de production auprès de DUO est indiqué comme encore à faire ; l'ancienne vérification par numéro de diplôme subsiste. Seul le premier diplôme renvoyé est retenu | `lib/emrex.ts:1-30`, `:455-483` ; `app/api/emrex/callback/route.ts:107-126` ; `lib/duo.ts` ; `app/api/duo/route.ts` | Risque faible sur les données (minimisation correcte). À confirmer : statut réel en production, et que le document EMREX complet (nom, date de naissance) n'est pas journalisé. |
| **Incitations tarifaires** (commits du 16 déc. 2026) | (1) **Tarif minimum 38 €** dans tous les écrans, aligné sur la présomption légale de contrat de travail en vigueur au 31 déc. 2026 ; *vérifié dans les formulaires, non confirmé côté serveur pour toutes les routes*. (2) **Aperçu de marché** pour l'institution qui publie : fourchette habituelle par fonction et zone, part des candidatures au tarif proposé, conseil de publier plus tôt ; seuils d'agrégation (5 tarifs, 3 institutions), mention d'une revue juridique. (3) **Alertes filtrées par tarif** : une nouvelle mission n'est notifiée qu'aux professionnels dont le tarif de profil est inférieur ou égal à l'offre ; la mission reste visible de tous dans la liste. (4) Côté professionnel : étiquettes de « sécurité » (rythme, délai, ponctualité de paiement), aide au calcul, boutons « accepter ce tarif » et « proposer mon tarif » de même taille. (5) Suivi admin de la « dynamique de marché ». L'intitulé du commit annonce l'objectif : baisser le coût pour les institutions | `lib/rechtsvermoeden.ts:30-41` ; `lib/markt-inzicht.ts:1-56` ; `lib/match-professionals.ts:3-20` ; `lib/push.ts:189-194` ; `lib/rekenhulp.ts` ; `components/MarktInzichtBlok.tsx:36-56` ; `app/admin/(beheer)/marktwerking/page.tsx` ; commit `3b97917` | **Risque Wet DBA et concurrence réel.** L'app ne fixe pas le tarif et le professionnel peut toujours contre-proposer, mais (a) l'objectif déclaré est de peser sur les prix ; (b) le filtrage des alertes pénalise en pratique un tarif plus élevé ; (c) l'aperçu de marché partage des prix entre institutions concurrentes, même agrégés. À soumettre au juriste. **Aucun outil de la mission ne doit calculer, suggérer ou relayer un tarif.** |

---

## 3. Ce que cela change dans les documents

### `docs/05` — spécification d'intégration

1. **Rien n'est construit côté app** : les phases A, B, C restent entièrement à faire ; la spécification reste valable dans son principe.
2. **Hébergement** : remplacer Vercel par Netlify (tâches planifiées par le répartiteur existant, traitements de moins de 60 s, donc envoi d'événements par petits lots).
3. **Facture groupée = objet principal** côté professionnels. La ressource `professional-invoices` doit exposer la facture groupée (période, rythme, jour convenu, échéance convenue, états payé / reçu / problème signalé) et ses déclarations.
4. **Facture de service par période** : exposer la période (2 ou 4 semaines), la facture de transition, l'adresse de facturation ; les comptes de test sont exclus.
5. **Nouveaux événements** à prévoir dans la boîte d'envoi : heures ajustées, litige d'heures ouvert / tranché, no-show confirmé, facture groupée prête / émise / déclarée payée / reçue / problème de réception.
6. **Signature** : l'app signe aujourd'hui sans horodatage. Garder le format horodaté de la spécification pour la nouvelle boîte d'envoi, sans casser les webhooks existants des institutions.
7. **Prérequis toujours manquants** : date de mise à jour sur les factures (lecture incrémentale), taux de TVA stocké, référence de paiement, numérotation unique (A6). L'écriture du paiement en retour remplace la saisie manuelle de l'admin.

### `docs/06` — facturation mensuelle

1. **La note est dépassée** : le regroupement par période existe, et c'est l'institution qui choisit le rythme.
2. **Le point 6 (choix du professionnel) est contredit par l'app.** À requalifier en question ouverte pour le juriste, avec deux options : rendre le rythme négociable comme le jour, ou documenter pourquoi le choix de l'institution reste compatible avec l'indépendance.
3. Le format UBL reste une évolution à part (non vérifié dans cette passe).

### `docs/07` — prompts pour le propriétaire de l'app

1. **Prompt 1 (correctifs de facturation)** : toujours nécessaire, à réécrire sur le code actuel. Ordre conseillé : A4 (devenue prioritaire), A2 + A3 (y compris facture groupée et échéance convenue), A5, A6, A7, A1 ; ajouter A10 et l'avoir (A8).
2. **Prompt 2 (références de l'institution)** : réduire. L'adresse de facturation existe ; restent nº de TVA, bon de commande, centre de coût, et l'usage de l'adresse sur les factures des professionnels.
3. **Prompt 3 (API finance)** : toujours entier ; l'adapter à la facture groupée et à la facture de service par période.
4. **Prompt 4 (regroupement mensuel)** : **à retirer**, l'équipe l'a construit. Ne garder que l'export UBL s'il reste souhaité.
5. **Prompt 5 (événements)** : toujours entier ; l'adosser au répartiteur Netlify et à la liste d'événements élargie.
6. **Nouveaux prompts** : clés d'intégration à périmètre ; contexte et actions pour le support (en réutilisant chat par sujet, litiges, signaux existants) ; relier la conversation de chat à l'utilisateur et au dossier par identifiant.
7. **Nettoyages à signaler** dans les prompts : fichier contradictoire sur le choix de la fréquence, commentaire de schéma sur les périodes de facture de service, message d'erreur périmé de l'accord par mission.

### `docs/08` — audit de la maquette support

1. **Litiges** : ils existent maintenant pour les heures et le no-show. Le support doit s'y brancher (consulter, ouvrir, voir la décision), pas en créer un second registre.
2. **Chat** : l'app trie déjà par sujet et par dossier. La boîte achetée doit recevoir ce contexte, pas le redemander.
3. **Signaux** : toujours deux webhooks émis ; le constat « le système est aveugle » tient. Des signaux internes existent toutefois et peuvent alimenter la boîte d'envoi.
4. **Règle de tarif minimum (38 €)** : l'app a tranché le 16 décembre, blocage dans les écrans. La question ouverte de la maquette (bloquer ou avertir) est à fermer côté support par un simple renvoi à la règle de l'app.
5. **Tarif de service** : confirmé à 3 € par heure hors TVA dans le code ; « 3 € par shift » dans la maquette est à corriger.
6. **Suppression automatique des pièces d'identité** : étendre la règle aux selfies de check-in et à toute image de visage qui arriverait par un canal de support.
7. **Indicateur d'indépendance** : l'app en a un (score et signaux côté institution). Le support le consulte, ne le recalcule pas.
8. **Boîte support** : toujours relevée une fois par jour ; la bascule vers l'outil acheté reste à planifier.

---

## 4. Questions à trancher avant l'étape 2

1. **Juriste** : fréquence de facturation imposée par l'institution, et mécanismes d'orientation des tarifs (aperçu de marché, alertes filtrées). Ce sont des choix de l'app, pas de la mission, mais ils fixent le cadre de tout ce que nous branchons dessus.
2. **Propriétaire de l'app** : accepte-t-il de traiter A4 avant l'ouverture de l'API finance ? Sans cela, le Finance Hub lirait des statuts de paiement faux côté professionnels.
3. **Prime de parrainage** : qui la verse, et par quel moyen ? Si c'est CaredIn, c'est une dépense à suivre dans le Finance Hub, distincte de tout paiement de mission.
4. **Biométrie** : existe-t-il une analyse d'impact (DPIA) et un registre de traitement à jour ? Non vérifiable dans le code.

---

## Re-vérification après la phase A (28 décembre 2026)

Copie de l'app au commit `6f8e62e2` (28 décembre 2026), qui contient `89cb116d` et deux fusions ultérieures sans rapport avec la facturation (notifications iOS et Android). Lecture du code côté serveur uniquement ; **les tests de l'app n'ont pas été lancés ici** et les applications mobiles n'ont pas été relues.

### État des anomalies

| Anomalie (libellés du §2) | État | Constaté dans le code |
|---|---|---|
| **A1** TVA recalculée à l'écran dans le suivi des débiteurs | **Fermée** | `app/admin/(beheer)/debiteuren/page.tsx` lit la TVA stockée par `serviceFactuurBedragen` |
| **A2** Numéro et échéance attribués au téléchargement | **Fermée** | `lib/factuurGenereren.ts` n'écrit plus en base ; `lib/factuur-uitgifte.ts` attribue numéro et échéance dans la transaction de l'accord |
| **A3** Date de facture = date de création | **Fermée** | La date imprimée est `akkoordAt` ; avant l'accord, le PDF porte « CONCEPT » sans date |
| **A4** « Payé » ne redescend pas sur les déclarations | **Fermée** | `lib/verzamelfactuur-betaald.ts`, utilisé par la route simple et la route groupée, dans une transaction |
| **A5** Lignes modifiables après émission d'une facture groupée | **Fermée** | `app/api/declaraties/[id]/regels/route.ts` : verrou de ligne sur la déclaration et la facture groupée, refus 409 après accord |
| **A6** Deux numérotations des factures de service | **Fermée** | `lib/serviceFactuurNummer.ts` : maximum + 1, reprise sur collision |
| **A7** Factures envoyées à l'e-mail de connexion | **Fermée** | `factuurOntvanger` : affacturage, puis e-mail de facturation, puis e-mail de connexion |
| **A8** Pas d'avoir | **Ouverte** | Conception seule : `docs/ontwerp-creditnotas.md` |
| **A9** Références de l'institution manquantes | **Fermée côté serveur, inutilisable en pratique** | Champs et PDF en place ; aucun écran de saisie (web ou mobile) |
| **A10** Pas de ligne de TVA pour un professionnel non exonéré | **Ouverte** | En attente du fiscaliste |

Le rapport du propriétaire échange les libellés A1 et A6 ; les deux sont fermées.

### Points relevés, par ordre d'importance

| # | Constat | Conséquence | Suite proposée |
|---|---|---|---|
| R1 | **Une facture émise n'est pas figée.** Le PDF est recalculé à chaque téléchargement depuis les données du jour : numéro de TVA, nom et adresse de l'institution, références de la dienst. Seuls le numéro, la date et l'échéance sont fixés à l'accord | Une facture déjà émise peut changer de contenu. L'API finance publierait une pièce instable | Prompt 17 de `docs/07` version 2.1, à fusionner avant le prompt 9 |
| R2 | **La concurrence n'est testée que sur une base simulée en mémoire.** Les tests de numérotation et de verrouillage n'exercent ni `pg_advisory_xact_lock`, ni `FOR UPDATE`, ni les clés uniques réelles | Les garanties « pas de doublon de numéro » reposent sur la lecture du code, pas sur un test contre PostgreSQL | Prompt 17, point 5 |
| R3 | **Pas de contrainte commune** aux numéros des factures simples et groupées : deux tables, deux clés uniques. Le verrou par professionnel couvre les deux routes d'accord | Tout futur chemin d'émission qui oublierait `geefFactuurUit` pourrait créer un doublon | Prompt 17, point 6 : un test échoue si un autre code écrit un numéro |
| R4 | **L'année du numéro vient de l'horloge du serveur**, la date imprimée du fuseau néerlandais (`lib/factuurNummer.ts:57`, `lib/serviceFactuurNummer.ts:46`) | Si le serveur est en UTC, une facture émise le 1er janvier entre 0 h et 1 h porte l'année précédente dans son numéro | Prompt 17, point 4 |
| R5 | **`betaalReferentie` n'est pas encore rempli** : la colonne existe, aucun code ne l'écrit | Attendu : c'est le prompt 10 qui y inscrit la référence bancaire reçue du Finance Hub | Aucune ; à contrôler après le prompt 10 |
| R6 | **Champs vides selon la boutique** : pas de numéro de commande chez Apple, pas de prix ni de devise chez Google | Le contrat finance doit les accepter vides | Prompt 9 ajusté en version 2.1 ; le Finance Hub ne lit pas ces champs aujourd'hui |
| R7 | La numérotation des factures de service trie des textes : au-delà de 9 999 factures par an, l'ordre casse | Lointain | À noter, sans urgence |
| R8 | Le numéro de TVA de l'institution n'est contrôlé que sur les caractères, pas sur le format | Une saisie erronée s'imprime telle quelle | Prompt 18 (facultatif) : aide au format, sans blocage |

### Écarts entre les prompts et le code, à reporter dans `docs/07`

- Prompt 1 : aucune route n'annule « payé » sur une facture groupée.
- Prompt 3 : pas de modification de ligne, seulement ajout et suppression.
- Prompt 5 : les shifts se créent par `app/api/shifts` et `app/api/v1/shifts` ; `Shift.locationId` n'est jamais renseigné.
- Prompt 6 : l'app ne connaît que « exonéré oui ou non » ; pas de régime des petites entreprises.
- Prompt 7 : un litige d'heures ne peut pas viser une facture déjà émise.

### Deux observations sur la conduite de la phase A

- Les pull requests ont été fusionnées par Claude, à la demande du propriétaire, et des comptages ont été lus sur la base de production. Les pilotes disaient qu'aucun accès à la production n'était nécessaire.
- Les prompts 5 et 7 ont été construits sur des branches non fusionnées, faute de minutes GitHub Actions.
