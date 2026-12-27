# Déployer la démo sur un VPS

> Ce dossier décrit la **démo** (données fictives). La production se trouve dans `deploy/production/` et sa procédure dans [docs/10-production-runbook.md](../docs/10-production-runbook.md).

Le POC tourne dans trois conteneurs Docker :
- **l'application** ;
- **PostgreSQL 16**, avec ses données dans un volume persistant (la base n'est pas exposée hors du serveur) ;
- **Caddy**, qui sert l'application en HTTPS et obtient puis renouvelle seul le certificat.

Tout le site est protégé par un identifiant et un mot de passe, puisque le POC n'a pas de comptes utilisateurs. Les données sont fictives.

## Prérequis
- **VPS** : Linux 64 bits (Ubuntu 24.04 ou Debian 12 par exemple), 1 vCPU et 2 Go de RAM au minimum. La compilation de l'application a besoin d'environ 1,5 Go de mémoire.
- **Ports** : 80 et 443 ouverts dans le pare-feu du VPS et chez l'hébergeur.
- **Nom de domaine** (recommandé) : un enregistrement DNS de type A, par exemple `erp-demo.votredomaine.nl`, qui pointe vers l'IP du VPS. Sans domaine, la démo est servie en HTTP simple sur l'adresse IP.

## Installation (une fois)
Connecté au VPS en SSH, avec un utilisateur qui peut lancer `sudo` :

```bash
curl -fsSL https://get.docker.com | sudo sh
```

```bash
git clone https://github.com/redaboutaa-sketch/caredin_erp.git && cd caredin_erp/deploy
```

Si le dépôt passe en privé, `git clone` demandera un accès GitHub, par exemple un token personnel ou une deploy key en lecture seule.

```bash
cp .env.example .env && nano .env
```

Dans `.env`, renseignez :

| Variable | Valeur |
|---|---|
| `DOMAIN` | Le nom de domaine, par exemple `erp-demo.votredomaine.nl`. Laissez `:80` si vous n'en avez pas. |
| `POSTGRES_PASSWORD` | Le mot de passe de la base de démo, lettres et chiffres uniquement. **Ne laissez pas `change-me-too`.** |
| `DEMO_USER` | L'identifiant à donner aux owners. |
| `DEMO_PASSWORD` | Un mot de passe long. **Ne laissez pas `change-me`.** |
| `DEMO_RESET` | `1` affiche un bouton **Reset demo data** pour repartir des mêmes données avant chaque démo. `0` le masque. |
| `ANTHROPIC_API_KEY` | Facultatif : lecture des factures PDF par Claude. |

Puis lancez :

```bash
sudo docker compose up -d --build
```

La première compilation prend quelques minutes. La démo est ensuite sur `https://<DOMAIN>`, ou sur `http://<IP du VPS>` sans domaine.

## Au quotidien

| Besoin | Commande (dans `caredin_erp/deploy`) |
|---|---|
| Voir l'état | `sudo docker compose ps` |
| Lire les logs | `sudo docker compose logs -f app` |
| Mettre à jour après un `git push` | `git pull && sudo docker compose up -d --build` |
| Repartir des données de démo | Bouton **Reset demo data** en bas à gauche, ou `sudo docker compose down -v && sudo docker compose up -d` |
| Arrêter la démo | `sudo docker compose down` |

## Sécurité
- Le POC est une démonstration : il n'a ni comptes utilisateurs ni chiffrement de la base. **N'y mettez aucune vraie donnée** (factures, IBAN, relevés bancaires) tant que l'étape « MVP production » de la feuille de route n'est pas faite.
- Changez le mot de passe dans `.env`, puis relancez `sudo docker compose up -d`.
- Le sélecteur de rôle reste visible : chacun peut agir comme n'importe quel utilisateur fictif, c'est voulu pour la démo.

## Support trial

[`support-chatwoot/`](support-chatwoot/README.md) installs the Chatwoot trial on a VPS. Written, not yet started on a server.

## Démo derrière un Traefik existant

Si le serveur a déjà Traefik sur les ports 80 et 443, utilisez `docker-compose.traefik.yml` à la place de `docker-compose.yml` (pas de Caddy, aucun port publié). Renseignez aussi dans `.env` : `TRAEFIK_NETWORK`, `TRAEFIK_ENTRYPOINT`, `TRAEFIK_CERTRESOLVER`, avec les valeurs de la configuration de Traefik. `DOMAIN` doit être un vrai nom d'hôte, pas `:80`.

Le réseau `internal` utilise la plage fixe `10.248.121.0/28`. Vérifiez qu'elle est libre sur votre serveur, sinon changez-la dans `docker-compose.traefik.yml`.

```bash
sudo docker compose -p caredin-finance-demo -f docker-compose.traefik.yml up -d --build
```

Installé et vérifié sur un serveur le 27 décembre 2026 : santé, accès protégé (401), redirection HTTPS, certificat, base non exposée et limite de requêtes. L'émission d'un nouveau certificat n'a pas été testée : celui d'une démo précédente a été repris.
