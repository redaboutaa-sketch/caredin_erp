# Couche données : plan

| | |
|---|---|
| **Statut** | Plan à valider. Rien n'est construit, aucun dépôt, aucune base, aucun outil créé. |
| **Date** | 27 décembre 2026 |
| **Suite de** | `docs/08` (§4.2 : « entonnoir d'inscription, motifs d'annulation, questions pour 100 shifts »), `docs/09` (app au commit `0d906d55` du 26 décembre 2026 ; l'app continue d'évoluer), `docs/11` (support) |

**Limite de ce document.** Je travaille à partir du résumé de votre demande pour cette étape (« couche données, plan seulement »), pas de son texte d'origine. Si elle contenait des attentes précises (indicateurs, outil, destinataires), dites-le-moi : le plan est fait pour être corrigé.

**Vérifié / déduit.**

- *Vérifié dans le Finance Hub* : un tableau de bord existe déjà (`lib/services/kpi.ts`), calculé à la demande sur sa propre base.
- *Vérifié dans la copie de l'app* : des écrans d'administration nommés `dashboard`, `financieel` et `marktwerking` existent. Je n'ai lu que leurs noms, pas leur contenu.
- *Déduit* : je n'ai trouvé dans le code de l'app aucun outil de mesure d'audience tiers (recherche sans résultat sur les noms courants). Une absence de résultat n'est pas une preuve.
- *Vérifié* (`docs/09` §2.5) : l'app n'expose ni API de lecture pour la finance ou le support, ni boîte d'envoi d'événements.

---

## 1. Conclusion

1. **La couche données ne doit pas devenir une quatrième source.** Elle sert à croiser ce que les trois systèmes savent déjà (app, Finance Hub, support). Elle contient des comptages et des faits sans identité, pas un fichier de personnes.
2. **Commencer sans nouvel entrepôt.** Les deux tiers des questions utiles se répondent dans le système qui détient la donnée. Seuls les croisements (support × activité, facturation × paiement) demandent un lieu commun.
3. **Ce lieu commun est petit** : une base PostgreSQL séparée à Francfort, alimentée par les événements de l'app et par des extraits agrégés chaque nuit, avec un outil de tableaux de bord hébergé par nous dans l'UE.
4. **La dépendance est la même que pour le support et la finance** : la boîte d'envoi d'événements de l'app. Sans elle, il n'y a que des extraits manuels.
5. **Trois interdits fixés dès le plan** : aucune donnée de l'art. 9 RGPD (visages, santé), aucun classement de professionnels, aucun indicateur qui oriente un tarif.

---

## 2. À quoi elle sert

| Question | Pour qui | Sources à croiser |
|---|---|---|
| Où les inscriptions s'arrêtent-elles, et combien de temps prend chaque contrôle ? | Opérations | App seule |
| Taux de shifts pourvus, délai pour pourvoir, par région et par type d'établissement | Direction, commercial | App seule |
| Annulations : par qui, combien d'heures avant, pour quel motif | Opérations | App seule |
| Délai entre heures soumises, approbation et facture émise | Finance, opérations | App seule |
| Délai de paiement des factures de service, par institution ; montant en retard | Finance | App + Finance Hub |
| Écart entre « payé » sur l'app et « reçu » en banque | Finance | App + Finance Hub |
| Questions de support pour 100 shifts, par sujet | Support, produit | Support + app |
| Part des questions rouges traitées dans le délai | Support | Support seul |
| Sujets de support qui précèdent une annulation ou un impayé | Produit | Support + app + Finance Hub |
| Coût fournisseur par centre de coût, par mois, contre budget | Direction | Finance Hub seul |

La liste est une proposition. Chaque indicateur retenu reçoit une définition écrite et un responsable (§6).

---

## 3. Règles qui encadrent tout le reste

1. **Dérivée, jamais source.** Aucune correction ne se fait dans la couche données. Un chiffre faux se corrige dans le système d'origine, puis se recalcule.
2. **Pas de personnes.** Les institutions sont des organisations : elles peuvent apparaître par leur identifiant et leur nom. Les professionnels n'apparaissent que comptés. Là où un parcours individuel est nécessaire (entonnoir d'inscription), la clé est un pseudonyme calculé par l'app, que la couche données ne peut pas inverser.
3. **Petits effectifs masqués.** Une case de moins de dix professionnels n'est pas affichée : dans une petite région, un chiffre peut désigner une personne.
4. **Exclusions fermes.** N'entrent jamais : selfies et empreintes faciales, pièces d'identité, VOG, BIG, BSN, IBAN, contenu des messages de support et du chat, notes libres, toute information sur un patient.
5. **Wet DBA.**
   - Aucun score, classement ou « meilleur profil » de professionnel : ce serait un outil d'attribution.
   - Aucun indicateur de tarif par professionnel, aucune recommandation de tarif. Les tarifs n'apparaissent qu'en distribution par région et par fonction, avec le masquage du point 3.
   - Aucun suivi du paiement d'un professionnel au-delà de ce que l'app déclare : CaredIn ne voit pas cet argent.
6. **Hébergement UE**, connexion personnelle, démo sur données fictives, production séparée. Mêmes garde-fous que le Finance Hub.
7. **Effacement.** Une demande d'effacement traitée dans l'app ne doit rien laisser ici. Avec des comptages et des pseudonymes non inversibles, c'est acquis par construction ; c'est la raison du point 2.

---

## 4. Architecture

### 4.1 Trois options

| Option | Principe | Pour | Contre |
|---|---|---|---|
| **A. Rien de nouveau** | Chaque système affiche ses propres chiffres | Aucune copie, aucun coût | Pas de croisement entre systèmes |
| **B. Petite base d'analyse** | Une base PostgreSQL dédiée reçoit des événements et des extraits agrégés ; un outil de tableaux de bord la lit | Croisements possibles, volume et coût faibles, même pile que le reste | Une base de plus à exploiter et à sauvegarder |
| **C. Entrepôt complet** | Entrepôt de données du marché, chaîne de transformation, catalogue | Passe à l'échelle | Disproportionné pour le volume actuel ; souvent hors UE par défaut ; compétences à recruter |

**Recommandation : A tout de suite, B ensuite, C écartée** tant que le volume ne l'impose pas.

### 4.2 Schéma cible (option B)

```mermaid
flowchart LR
  A[App CaredIn] -- événements signés --> R[Réception]
  A -- extrait agrégé de nuit, API en lecture --> R
  F[Finance Hub] -- vues en lecture --> R
  S[Outil de support] -- compteurs et délais, sans contenu --> R
  R --> B[(Base d'analyse, Francfort)]
  B --> T[Tableaux de bord, hébergés dans l'UE]
  T --> U[Direction, finance, opérations, support]
```

| Élément | Choix proposé | Remarque |
|---|---|---|
| Base | PostgreSQL géré à Francfort, projet séparé de la production du Finance Hub | Une fuite ici ne touche pas les données de paiement |
| Alimentation au fil de l'eau | Abonné supplémentaire de la boîte d'envoi de l'app (`docs/05` §8) | Troisième abonné après le support et le Finance Hub |
| Alimentation de nuit | Extraits **déjà agrégés** par chaque système | L'agrégation se fait à la source : le détail ne voyage pas |
| Tableaux de bord | Outil libre hébergé par nous (Metabase est le candidat naturel ; à confirmer par un essai) | Aucune donnée chez un éditeur tiers |
| Accès | Connexion personnelle, rôles par domaine (finance, opérations, support, direction) | Un rôle ne voit que ses tableaux |

### 4.3 Modèle de données (esquisse)

Des tables de faits, à la maille la plus fine **sans identité** :

| Fait | Maille | Axes | Mesures |
|---|---|---|---|
| Shift | Un shift | Date, institution, région, fonction | Publié, pourvu, annulé, délai pour pourvoir, heures |
| Annulation | Une annulation | Date, auteur (institution ou professionnel, sans nom), tranche d'heures avant le début, motif | Nombre |
| Étape d'inscription | Un passage d'étape | Date, étape, pseudonyme | Durée dans l'étape |
| Déclaration d'heures | Une déclaration | Date, institution | Délais soumission, approbation, émission ; approbation automatique |
| Facture de service | Une facture | Date, institution, période | Montant, délai de paiement, étape de relance |
| Paiement reçu | Un rapprochement | Date, institution | Montant, écart avec la date déclarée sur l'app |
| Question de support | Une question | Date, sujet, canal, couleur, type de demandeur | Délai de première réponse, de résolution, respect du délai |
| Dépense fournisseur | Une ligne comptable | Date, centre de coût, compte | Montant |

Clés communes, sans rapprochement par nom ni par adresse e-mail : identifiant d'institution, numéro KvK, numéro de facture de service, identifiant de shift.

---

## 5. Ce qui dépend des autres systèmes

| Système | Ce qu'il faut | État au 27 décembre 2026 |
|---|---|---|
| **App** | Boîte d'envoi d'événements ; périmètre `analytics:read` sur la clé d'intégration ; extrait agrégé de nuit ; calcul du pseudonyme côté app | Rien n'existe. Ce sont des prompts pour le propriétaire de l'app (réécriture de `docs/07`) |
| **Finance Hub** | Vues en lecture pour les factures de service, les paiements rapprochés et les dépenses | Les données existent ; les vues sont à écrire, dans ce dépôt |
| **Support** | Export des compteurs et des délais par l'API de l'outil | Dépend de l'outil retenu à l'essai (`docs/11`) |

Deux anomalies de l'app pèsent sur la qualité des chiffres (`docs/09`) : « payé » ne redescend pas d'une facture groupée vers ses déclarations (A4), et le numéro de facture attribué avant l'accord (A2). Tant qu'elles sont ouvertes, les indicateurs de paiement côté professionnels sont à afficher avec un avertissement, ou pas du tout.

---

## 6. Gouvernance

- **Dictionnaire d'indicateurs** : nom, définition en une phrase, formule, source, responsable métier, date de dernière revue. Un indicateur sans définition n'est pas publié.
- **Registre de traitement et analyse d'impact** : à mettre à jour par CaredIn avant toute donnée réelle. La présence de pseudonymes suffit à en faire un traitement de données personnelles.
- **Conservation** : faits détaillés 24 mois, agrégats mensuels sans limite ; à confirmer par le juriste.
- **Contrôle de cohérence** chaque nuit : les totaux de la couche données sont comparés à ceux de la source ; un écart bloque la publication du tableau concerné.
- **Journal** des consultations et des exports.

---

## 7. Lots proposés

| Lot | Contenu | Dépend de | Arrêt obligatoire |
|---|---|---|---|
| **D0** | Atelier d'une heure : choisir dix indicateurs au plus, nommer un responsable par indicateur | Vous | — |
| **D1** | Option A : compléter le tableau de bord du Finance Hub (délai de paiement, retard par institution, dépenses contre budget) | Rien | Avant commit |
| **D2** | Vues en lecture du Finance Hub pour la couche données, avec tests | D1 | Avant commit |
| **D3** | Base d'analyse et outil de tableaux de bord en démo, sur données fictives ; contrôle de cohérence | D2 | Avant toute création de service payant |
| **D4** | Branchement de l'app : événements et extrait de nuit | Prompts exécutés par le propriétaire de l'app | Avant toute donnée réelle : registre, analyse d'impact, accord de sous-traitance |
| **D5** | Branchement du support | Outil retenu | Idem |

D1 et D2 peuvent se faire maintenant, sans attendre personne. Tout le reste attend l'app ou une décision.

---

## 8. Décisions à prendre

| # | Décision | Ma proposition |
|---|---|---|
| DA-1 | Les dix premiers indicateurs et leurs responsables | Partir du tableau du §2 |
| DA-2 | Option d'architecture | A maintenant, B ensuite |
| DA-3 | Parcours individuels par pseudonyme, ou comptages seuls | Comptages seuls au départ ; pseudonyme uniquement pour l'entonnoir d'inscription, si le juriste l'accepte |
| DA-4 | Seuil de masquage des petits effectifs | Dix |
| DA-5 | Outil de tableaux de bord | Essai d'un outil libre hébergé par nous |
| DA-6 | Tarifs dans la couche données | Distribution par région et fonction seulement ; à valider par le juriste avec les points Wet DBA déjà signalés dans `docs/09` |
