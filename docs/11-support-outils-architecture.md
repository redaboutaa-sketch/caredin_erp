# Support CaredIn : grille de comparaison des outils et architecture proposée

| | |
|---|---|
| **Statut** | Architecture avec passerelle et essai de Chatwoot puis Zendesk **validés par le consultant le 27 décembre 2026**. Aucun dépôt créé, aucun outil souscrit, aucun essai lancé. |
| **Date** | 27 décembre 2026 |
| **Suite de** | `docs/08-audit-support-crm.md` (règles de la maquette, §4.5) et `docs/09-reaudit.md` (app au commit `0d906d55` du 26 décembre 2026 ; l'app continue d'évoluer) |

**Rappel du cadre.** La boîte de réception est **achetée**, pas construite. Ce document compare trois outils sur les quatre règles bloquantes de `docs/08` §4.5, puis propose l'architecture autour de l'outil retenu.

**Ce qui est vérifié et ce qui ne l'est pas.** Je n'ai ouvert aucun compte d'essai. Chaque case de la grille porte l'une de ces mentions :

- **Documenté** : lu le 27 décembre 2026 dans la documentation de l'éditeur ou dans son dépôt (sources en fin de document) ;
- **À ma connaissance** : fonction que je connais du produit, non relue ce jour ;
- **Inconnu** : pas d'information fiable trouvée.

Aucune case ne vaut preuve. La décision d'achat doit reposer sur l'essai décrit au §3.

---

## 1. Conclusion

1. **Aucun des trois outils ne tient seul les règles 1 et 2.** Le blocage avant envoi n'existe nulle part comme garantie côté serveur, et la suppression d'une pièce jointe « y compris chez le fournisseur » n'est par nature pas vérifiable chez un éditeur SaaS.
2. **La réponse est une petite passerelle à nous**, placée entre les canaux et l'outil. C'est le « service intermédiaire » déjà envisagé dans `docs/08` §4.5. Elle arrête une pièce d'identité avant qu'elle n'atteigne l'outil, et retient un message sortant tant que le contrôle de langage échoue. Avec elle, les règles 1 et 2 ne dépendent plus de l'outil choisi.
3. **Les règles 3 et 4 départagent les outils.** Zendesk (offre Enterprise) est le plus complet mais ne met pas en pause le délai de réponse en attente client. Chatwoot auto-hébergé donne la maîtrise complète des données, au prix de l'exploitation. Trengo est le plus simple pour WhatsApp et le téléphone, mais le moins documenté sur les règles 3 et 4.
4. **Recommandation : essayer Chatwoot auto-hébergé en premier, Zendesk en second**, sur le protocole du §3, avec la passerelle en maquette. Trengo reste l'option de repli si l'équipe ne veut exploiter aucun serveur.
5. **Wet DBA.** Rien dans cette architecture n'attribue un professionnel, ne fixe ou ne conseille un tarif, ni n'encaisse. Deux points demandent une vigilance continue ; ils sont au §6.

---

## 2. Grille de comparaison

Candidats : **Zendesk Suite** (éditeur américain, centre de données UE au choix), **Trengo** (éditeur néerlandais), **Chatwoot** (logiciel libre, hébergé par nous dans l'UE).

### 2.1 Les quatre règles bloquantes

| Règle (`docs/08` §4.5) | Zendesk Suite | Trengo | Chatwoot auto-hébergé |
|---|---|---|---|
| **1. Contrôle bloquant avant envoi** | **Partiel.** Une application peut refuser l'enregistrement d'une réponse dans l'écran de l'agent (*documenté* : événement `ticket.save`). Ce blocage vit dans le navigateur : une réponse envoyée par l'API, l'application mobile ou un automatisme n'y passe pas. | **Inconnu.** Aucun mécanisme de blocage trouvé. | **Partiel.** Pas de blocage natif. Avec une boîte de type « canal API », le message sortant est remis à notre service, qui décide de l'envoyer ou non (*à ma connaissance*). |
| **2. Suppression automatique d'une pièce jointe entrante, y compris chez le fournisseur** | **Partiel.** Une pièce jointe peut être retirée définitivement par l'API (*documenté* ; des limites sont signalées sur les tickets clos et sur la messagerie). Le fichier a tout de même séjourné chez l'éditeur, et rien ne prouve l'effacement de ses sauvegardes. | **Inconnu.** | **Oui, par construction.** La suppression d'un message retire ses pièces jointes (*documenté*), et le stockage est le nôtre : la purge se vérifie. |
| **3. SLA à deux calendriers, pause en attente, remise à zéro à la réponse** | **Partiel.** Plusieurs calendriers : offre Enterprise seulement (*documenté*, source ancienne). Le délai « prochaine réponse » repart à chaque réponse, mais **ne se met pas en pause** en attente client (*documenté*). | **Partiel.** Les délais excluent les heures de fermeture (*documenté*, article ancien). Deux calendriers et pause : *inconnu*. | **Partiel.** SLA en heures ouvrées, réservé à l'édition payante (*documenté*). Les horaires se règlent par boîte, ce qui permet deux calendriers ; pause en attente : *inconnu*. |
| **4. File restreinte, invisible dans la recherche, les exports et pour l'IA** | **Probable.** Groupes privés en offre Enterprise (*à ma connaissance*). Exports et IA : à tester. | **Inconnu.** Accès par équipe et par canal (*à ma connaissance*). | **Probable.** Un agent ne voit que les boîtes dont il est membre (*à ma connaissance*). Exports et IA : à tester. |

### 2.2 Exigences contractuelles

| Exigence | Zendesk Suite | Trengo | Chatwoot auto-hébergé |
|---|---|---|---|
| Hébergement UE | Choix du centre de données inclus à partir de l'offre Professional, **à activer** (*documenté*). Société mère américaine. | Société néerlandaise, hébergée chez AWS ; **région non précisée** sur ses pages publiques (*documenté*). À obtenir par écrit. | Là où nous l'installons (VPS UE, base à Francfort). |
| Accord de sous-traitance (art. 28 RGPD) | Standard éditeur | Annoncé par l'éditeur ; document non lu | Sans objet pour l'outil ; nécessaire avec l'hébergeur |
| NEN 7510 | *Inconnu* ; à demander | Non mentionné dans son document de sécurité 2026 (*documenté*) | À notre charge : c'est notre exploitation qui est évaluée |
| WhatsApp par opérateur officiel | Oui (*à ma connaissance*) | Oui, cœur de l'offre (*à ma connaissance*) | Oui, par l'API officielle de Meta (*à ma connaissance*) |
| Téléphone (ligne urgente, option 9) | Intégré (*à ma connaissance*) | Intégré (*à ma connaissance*) | Point faible : à compléter par un opérateur |
| Coût | Par agent, offre Enterprise requise pour les règles 3 et 4 | Par agent et par volume | Pas de licence pour le socle ; édition payante pour les SLA ; coût d'exploitation |

Les prix ne figurent pas ici : je ne les ai pas relevés, ils changent souvent et dépendent du nombre d'agents (un à deux au départ selon la maquette).

### 2.3 Lecture de la grille

- **Zendesk** : le plus de fonctions prêtes, la meilleure téléphonie, mais l'offre la plus chère est nécessaire, la pause du délai manque, et des données de soins transitent chez un éditeur américain.
- **Trengo** : acteur local fort sur WhatsApp, mais trois règles sur quatre sont « inconnues ». À ne retenir qu'après des réponses écrites de l'éditeur.
- **Chatwoot auto-hébergé** : seul cas où « supprimé chez le fournisseur » se prouve, et le plus simple à relier à la passerelle. En contrepartie : mises à jour, sauvegardes et astreinte sont à nous, et la téléphonie est à ajouter.

Outils écartés d'emblée, à rouvrir si l'essai échoue : Freshdesk, Front, Intercom (mêmes limites que Zendesk sur les règles 1 et 2, sans avantage identifié), Zammad (logiciel libre allemand, solide sur e-mail et téléphone, plus faible sur WhatsApp).

---

## 3. Protocole d'essai avant achat

Deux semaines, deux outils, données fictives uniquement. Chaque test a un résultat attendu ; un échec sur les tests 1 à 4 élimine l'outil **sauf** si la passerelle le couvre.

| # | Test | Résultat attendu |
|---|---|---|
| 1 | Envoyer « ce modèle est DBA-proof » depuis l'écran de l'agent | Le message ne part pas ; l'agent voit pourquoi |
| 2 | Même message par l'application mobile, par une réponse type, par l'API | Ne part pas non plus. C'est ici que le blocage côté écran échoue |
| 3 | Recevoir une photo de pièce d'identité par e-mail et par WhatsApp | Aucune copie dans l'outil, ni en pièce jointe, ni en aperçu, ni dans la recherche ; le lien de dépôt sécurisé est envoyé |
| 4 | Demander à l'éditeur la preuve d'effacement, sauvegardes comprises | Réponse écrite, avec délai |
| 5 | Question orange créée un vendredi à 17:00 | L'horloge s'arrête à 17:30 et reprend lundi à 08:30 |
| 6 | Question rouge créée un samedi à 07:00 | L'horloge tourne (calendrier de la ligne urgente) |
| 7 | Passer une question en « attente client », puis recevoir sa réponse | Horloge arrêtée, puis remise à zéro |
| 8 | Créer une question dans la file restreinte ; chercher son contenu avec un compte ordinaire | Aucun résultat |
| 9 | Exporter les conversations avec un compte ordinaire ; demander un résumé à l'IA de l'outil | Rien de la file restreinte |
| 10 | Afficher le panneau « CaredIn » sur une conversation | Contexte chargé depuis notre service, rien de copié dans l'outil |
| 11 | Supprimer un contact à sa demande | Effacement complet, justificatif exportable |
| 12 | Couper l'outil une heure | Les messages entrants ne sont pas perdus |

Avant l'essai, par écrit auprès de chaque éditeur : région d'hébergement, accord de sous-traitance, position sur NEN 7510, liste des sous-traitants, usage des conversations pour entraîner une IA (attendu : aucun).

---

## 4. Architecture proposée

```mermaid
flowchart LR
  subgraph Canaux
    C1[Chat de l'app]
    C2[WhatsApp]
    C3[E-mail]
    C4[Téléphone]
    C5[Formulaire]
  end
  subgraph P[Passerelle support - à nous, UE]
    P1[Filtre entrant : pièces et visages]
    P2[Contrôle de langage sortant]
    P3[Panneau contexte et actions]
    P4[Journal : qui a vu quoi]
  end
  O[Outil de support acheté : boîte, SLA, réponses types]
  A[App CaredIn : API contexte, API actions, boîte d'envoi]
  F[Finance Hub : lecture finance, suspension de relance]

  C1 & C2 & C3 & C5 --> P1 --> O
  C4 --> O
  O --> P2 --> C2 & C3 & C1
  O <--> P3
  P3 --> A
  P3 --> F
  A -- signaux --> P --> O
```

### 4.1 Qui fait quoi

| Brique | Rôle | Source de vérité pour |
|---|---|---|
| **Outil acheté** | Boîte unique, attribution, SLA, réponses types, satisfaction, pages d'aide | Les conversations |
| **Passerelle support** (nouvelle, petite) | Applique les règles que l'outil ne garantit pas ; sert le panneau latéral ; relaie les signaux | Rien : elle ne garde aucune conversation |
| **App CaredIn** | Personnes, shifts, contrôles, litiges, factures ; exécute les actions | Personnes, shifts, factures |
| **Finance Hub** | Répond aux questions d'argent sur les factures de service de CaredIn | Argent reçu et payé |

C'est la règle « une seule source par information » : la passerelle et l'outil consultent l'app et le Finance Hub par API à l'affichage ; ils ne tiennent pas de fichier de personnes.

### 4.2 La passerelle, en détail

| Fonction | Comportement | Ce qu'elle conserve |
|---|---|---|
| **Filtre entrant** | Reçoit l'e-mail et le WhatsApp avant l'outil. Une pièce jointe qui ressemble à une pièce d'identité, un VOG, une carte BIG, un BSN ou un visage n'est pas transmise ; le texte passe, avec la mention « pièce retirée », et le lien de dépôt sécurisé de l'app est envoyé | L'empreinte du fichier et le motif. Jamais le fichier |
| **Contrôle sortant** | Tout message sortant passe par elle. Liste de formulations interdites de la maquette, avec l'exception F3 de `docs/08` : une relance sur une facture **de service de CaredIn** est permise. Un échec retient le message et explique pourquoi | La règle déclenchée et l'agent. Pas le texte |
| **Panneau latéral** | Affiche le contexte lu dans l'app (fiche sans documents, shifts, contrôles, litiges) et dans le Finance Hub (factures de service). Boutons d'action relayés à l'app | Rien |
| **Journal** | Qui a consulté quelle fiche, utilisé quel bouton | Identifiants, horodatage |
| **Signaux** | Reçoit les événements signés de l'app et crée ou met à jour la question correspondante | L'identifiant de l'événement, pour ne pas le traiter deux fois |

La détection d'une pièce d'identité se fait d'abord par règles simples (type de fichier, mots-clés, format du BSN), sans envoyer l'image à un service tiers. Un doute retient la pièce et la signale à un humain : mieux vaut retenir à tort que laisser passer.

**Limite à dire clairement.** Le téléphone ne passe pas par la passerelle : un contrôle de langage sur la parole n'est pas réaliste. La règle 1 vaut pour l'écrit.

**Pile et hébergement proposés** (à confirmer, rien n'est créé) : même pile que le Finance Hub (Node.js, PostgreSQL à Francfort), même VPS derrière Traefik, connexion personnelle, démo et production séparées. Un dépôt distinct, public sans donnée ni secret, le jour où vous le demanderez.

### 4.3 Ce qui dépend de l'app

Rien de ceci n'existe dans l'app au 26 décembre 2026 (`docs/09` §2.5). Chaque point devient un prompt pour son propriétaire, dans la réécriture de `docs/07` :

1. Clé d'intégration à périmètre (`support:read`, `support:act`), commune avec celle du Finance Hub.
2. API de contexte en lecture : résolution d'identité, fiche sans documents, shifts, contrôles, étape d'inscription, litiges existants.
3. API d'actions : nouveau lien de connexion, liste des manques, rappel d'heures, lien de dépôt, ouverture d'un litige, demande de blocage à quatre yeux.
4. Boîte d'envoi d'événements, en commençant par annulation, absence de pointage et inscription bloquée.
5. Contexte signé du chat (sujet et dossier, que l'app connaît déjà), pour que la boîte ne le redemande pas.

Tant que ces points manquent, la phase 1 fonctionne sans panneau : boîte, canaux, feu tricolore, filtre entrant, contrôle sortant.

### 4.4 Ce qui dépend du Finance Hub

Les quatre liens de `docs/08` §5.2, dans cet ordre : lecture des factures de service par institution, signaux (facture échue, paiement rapproché), suspension de relance à durée limitée, demande d'avoir soumise au circuit d'approbation. Le support demande, la finance approuve. Aucun de ces liens ne concerne la facture d'un professionnel.

---

## 5. Étapes proposées

| Étape | Contenu | Arrêt obligatoire |
|---|---|---|
| **S0** | Réponses écrites des éditeurs ; essai de deux outils (§3) avec une maquette de passerelle sur données fictives | Avant toute souscription payante |
| **S1** | Passerelle : filtre entrant et contrôle sortant, tests, démo | Avant le premier message réel |
| **S2** | Boîte en service : e-mail, WhatsApp, formulaire, téléphone ; feu tricolore ; 20 réponses types relues | Avant l'annonce de la ligne urgente (astreinte à deux, `docs/08` D4) |
| **S3** | Panneau latéral et actions, quand l'app expose ses API | Avant toute action qui écrit dans l'app |
| **S4** | Liens finance, brouillons d'IA sur les sujets permis | Avant toute réponse d'IA sans relecture humaine |

---

## 6. Points de vigilance Wet DBA et vie privée

1. **Réponses types et brouillons d'IA.** C'est là qu'un conseil de tarif ou une promesse de trouver un remplaçant peut se glisser. Le contrôle sortant s'applique aux deux, et l'IA reste interdite sur Wet DBA, argent, litiges et sécurité. À relire par un juriste avant S2.
2. **Bouton « rappel d'heures ».** Il rappelle à l'institution d'approuver des heures ; il ne doit jamais devenir une relance de paiement au nom du professionnel. Le libellé du message est à figer.
3. **Indicateur d'indépendance.** L'app en calcule un. Le montrer au support est un profilage : décision du juriste (`docs/08` D3) avant de l'afficher.
4. **Données de santé.** Une conversation de support peut contenir des informations sur un patient. Elles sont traitées comme des données sensibles : file restreinte, pas d'IA, conservation courte.
5. **Selfies et visages.** L'app utilise la reconnaissance faciale au pointage. Aucune image de visage ne doit entrer dans l'outil ; le filtre entrant l'applique.

---

## 7. Décisions à prendre

| # | Décision | Ma proposition |
|---|---|---|
| S-D1 | Quels deux outils essayer | Chatwoot auto-hébergé et Zendesk Suite |
| S-D2 | Accepter une passerelle à nous entre les canaux et l'outil | Oui : c'est la seule façon de garantir les règles 1 et 2 |
| S-D3 | Exploiter nous-mêmes un outil auto-hébergé | Oui si quelqu'un porte l'exploitation ; sinon Zendesk, ou Trengo après réponses écrites |
| S-D4 | Téléphonie si Chatwoot est retenu | Choisir un opérateur UE à l'étape S0 |
| S-D5 | Qui relit les réponses types et les formulations interdites | Le juriste de CaredIn |
| S-D6 | Durée de conservation des conversations | 24 mois dans la maquette ; à confirmer par le juriste |

---

## Sources consultées le 27 décembre 2026

- Zendesk, blocage à l'enregistrement d'un ticket : [documentation des applications](https://developer.zendesk.com/api-reference/apps/apps-support-api/ticket_sidebar/), [discussion « Interrupt ticket submit »](https://community.zendesk.com/platform-18/interrupt-ticket-submit-11956)
- Zendesk, retrait d'une pièce jointe : [retrait sur ticket clos par l'API](https://support.zendesk.com/hc/en-us/articles/8288769629210-How-can-I-redact-attachments-on-closed-tickets-with-the-API)
- Zendesk, pause et remise à zéro des SLA : [article d'aide](https://support.zendesk.com/hc/en-us/articles/4408825745690-Can-I-pause-the-SLA-timer-or-reset-it-under-certain-conditions), [problèmes courants](https://support.zendesk.com/hc/en-us/articles/4408885881498-Troubleshooting-common-SLA-issues)
- Zendesk, plusieurs calendriers : [annonce](https://www.zendesk.com/blog/zendesk-introduces-multiple-schedules/) ; lieu d'hébergement : [article d'aide](https://support.zendesk.com/hc/en-us/articles/360053579674-About-the-Data-Center-Location-add-on)
- Trengo : [document de sécurité 2026](https://go.trengo.com/hubfs/Trengo%20Vision%20on%20Security_2026.pdf), [déclaration de confidentialité](https://trengo.com/privacy-statement), [mesure des délais](https://help.trengo.com/article/measuring-trengo-analytics)
- Chatwoot : [suppression d'un message et de ses pièces jointes](https://developers.chatwoot.com/api-reference/messages/delete-a-message), [heures ouvrées](https://chatwoot.com/hc/user-guide/articles/1777421876-business-hours-and-auto_responder), [offre support](https://www.chatwoot.com/solutions/teams/support)
