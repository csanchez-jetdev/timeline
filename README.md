<div align="center">

<img src="public/favicon.svg" width="64" height="64" alt="">

# Timeline

**Le planning du projet, sur une slide.**

Des projets en lignes, des phases en flèches, des jalons datés.<br>
Modifiez directement sur le dessin, exportez en PowerPoint, Google Slides ou PNG.<br>
Sans compte, sans installation, et sans serveur qui voie vos données.

[![Site en ligne](https://img.shields.io/website?url=https%3A%2F%2Ftimeline.c-sanchez.fr&label=site&up_message=en%20ligne&down_message=hors%20ligne)](https://timeline.c-sanchez.fr)
[![Licence](https://img.shields.io/github/license/csanchez-jetdev/timeline?label=licence&color=cf4329)](LICENSE)
[![Données](https://img.shields.io/badge/donn%C3%A9es-dans_votre_navigateur-2f6f4f)](#vos-données-restent-chez-vous)
<br>
[![Nuxt](https://img.shields.io/badge/Nuxt-4.7-00DC82?logo=nuxt&logoColor=white)](https://nuxt.com)
[![Vue](https://img.shields.io/badge/Vue-3.5-4FC08D?logo=vuedotjs&logoColor=white)](https://vuejs.org)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.3-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)

[**Ouvrir l'application**](https://timeline.c-sanchez.fr) · [Voir les exemples](https://timeline.c-sanchez.fr/#exemples) · [Lancer en local](#lancer-en-local) · [Héberger avec Docker](#héberger-votre-instance)

<br>

<img src="docs/captures/accueil.webp" alt="Page d'accueil de Timeline : le titre « Le planning du projet, sur une slide » au-dessus d'une roadmap produit en quatre lignes" width="100%">

</div>

## Ce que fait l'outil

- **Édition sur le rendu.** Un double-clic sur la ligne d'un projet pose un jalon à cette date. Un glisser sur une ligne vide dessine une phase. On tire le symbole d'un jalon, la flèche d'une phase ou ses bords pour changer les dates, et le libellé d'un jalon ou le nom d'une phase pour le placer : il saute à la place la plus proche, au-dessus ou en dessous de la bande ; le nom d'une phase va aussi dans sa flèche, et se décale au jour près.
- **Des libellés qui ne se chevauchent pas.** Les titres des jalons se rangent d'eux-mêmes en couloirs, au-dessus et au-dessous de la bande.
- **Des phases en parallèle.** Deux phases qui se chevauchent s'affichent l'une sous l'autre, dans la ligne du même projet.
- **Trois exports.** Une image PNG en haute définition, un PowerPoint aux formes natives modifiables (le détail des jalons part dans les notes de la slide), et le même fichier à importer dans Google Slides.
- **Huit styles**, du Tableau au Gantt et à la Roadmap, choisis sur des aperçus de votre propre timeline. Le fond est libre, la couleur et la forme de chaque type de jalon aussi, et les types se renomment (« Décision » devient « COPIL »).
- **Une échelle qui s'adapte.** Au mois, ou au jour quand la période dure 62 jours ou moins, avec les week-ends masquables.
- **Un repère « aujourd'hui »**, une légende, le titre dans l'image : chaque élément s'affiche ou se masque.
- **Une alerte de lisibilité.** L'éditeur prévient quand un libellé passerait sous 7,5 pt sur la slide.
- **Six exemples** à ouvrir dans l'éditeur : projet client, projet étudiant, roadmap produit, déménagement, congés d'équipe, vacances en famille.
- **À plusieurs, en direct.** Un lien « Peut modifier » ou « Lecture seule » fait entrer d'autres personnes dans la timeline ouverte, pour une durée choisie. Chacun voit aussitôt les modifications des autres, leur pointeur et leur sélection, sous le nom qu'ils ont choisi. La fonction n'apparaît que si l'instance a un [relais](#le-relais-des-sessions-à-plusieurs).
- **Avec une IA.** ChatGPT, Claude, Le Chat ou un agent de code pose les questions sur le projet ou reprend un planning existant, puis rend la timeline : un JSON à coller, ou un lien qui l'ouvre directement.

## Captures

<img src="docs/captures/editeur.webp" alt="L'éditeur : la timeline « Refonte du portail client » posée sur un canevas, le jalon « COPIL de cadrage » sélectionné et ses propriétés (titre, date, type, détail) dans le panneau de droite" width="100%">

<p align="center"><sub>L'éditeur : on modifie la page telle qu'elle sera exportée. Le panneau de droite montre la sélection.</sub></p>

<table>
  <tr>
    <td width="50%"><img src="docs/captures/apercu.webp" alt="Le mode Aperçu : la timeline posée sur une slide 16:9 avec son titre"></td>
    <td width="50%"><img src="docs/captures/export.webp" alt="La fenêtre d'export : choix entre image PNG, PowerPoint et Google Slides, et vignettes des styles"></td>
  </tr>
  <tr>
    <td align="center"><sub>Le mode Aperçu montre la slide telle que l'export la pose.</sub></td>
    <td align="center"><sub>L'export : format, style, taille des libellés sur la slide.</sub></td>
  </tr>
</table>

## Vos données restent chez vous

Tout tourne dans le navigateur : la mise en page, l'édition, les exports et l'encodage du lien. Le site est un ensemble de fichiers statiques et le serveur ne reçoit jamais le contenu d'une timeline, ce qui compte pour un planning client.

| Pour… | Ce que fait l'outil |
|---|---|
| Retrouver ses timelines | Chaque timeline reste dans le `localStorage` du navigateur, sur cet appareil, et la page Mes timelines les liste. Effacer les données du site les efface. |
| Garder une version | Un fichier JSON, qui se rouvre, se versionne et se compare. |
| Modifier à plusieurs | Une session temporaire. La timeline reste dans le navigateur de la personne qui partage ; les autres la reçoivent par un relais qui ne voit passer que des messages chiffrés de bout en bout. Rien n'est gardé chez les invités, sauf la copie qu'ils choisissent d'ajouter. |
| Transmettre | Un lien qui contient toute la timeline, compressée dans le fragment (`#…`) de l'adresse. Le navigateur n'envoie jamais le fragment au serveur ([RFC 3986, §3.5](https://www.rfc-editor.org/rfc/rfc3986#section-3.5)). Toute personne qui reçoit le lien peut donc lire la timeline. |

## Avec une IA

Le site n'a pas de serveur : une IA ne peut rien lui envoyer. Elle lit les instructions de Timeline, construit la timeline avec vous, et c'est vous qui la rapportez sur le site. Dans **Créer une timeline**, la carte **Avec une IA** guide les trois étapes.

| L'IA… | Elle lit les instructions par… | La timeline arrive sur le site par… |
|---|---|---|
| de chat (ChatGPT, Claude, Le Chat, Copilot) | un message court qui pointe vers [`/llms.txt`](https://timeline.c-sanchez.fr/llms.txt), ou les instructions complètes à coller si elle ne lit pas le web | le JSON qu'elle rend, collé dans **Avec une IA** |
| qui exécute du code (Claude Code, Codex, ChatGPT avec Python) | le même message, ou le skill Claude | un lien `/editeur#json=…` qu'elle fabrique en une commande ; un agent qui tourne sur votre poste l'ouvre dans votre navigateur |
| qui écrit sur le disque | idem | le fichier `timeline.json`, ouvert avec la carte **Importer un fichier** |

Les instructions suivent l'entretien (l'IA demande le titre, la période, les lignes, puis les phases et les jalons) ou la reprise d'un planning existant (tableur, export MS Project ou Jira, capture de Gantt) : elle ne pose alors que les questions qui manquent. Elle ne fixe aucune date elle-même. Si le site refuse le JSON, son message nomme le champ fautif : copié dans la conversation, il suffit à l'IA pour corriger.

Le **skill Claude** (`timeline-skill.zip`, à télécharger dans **Avec une IA**) contient les mêmes instructions : Claude sait alors faire une timeline sans qu'on lui colle de message. Sur claude.ai : Paramètres, Capacités, Skills. Dans Claude Code :

```sh
unzip timeline-skill.zip -d ~/.claude/skills/
```

Les informations du projet passent par l'IA choisie, avec ses propres conditions : pour un planning client, suivez les règles de votre organisation.

## Détail technique

### Pile

| Brique | Rôle |
|---|---|
| [Nuxt 4](https://nuxt.com) (`nuxt generate`) | Site statique. Les pages publiques sont prérendues en HTML ; l'éditeur ne tourne que dans le navigateur (`ssr: false`). |
| [Vue 3.5](https://vuejs.org) et [Tailwind CSS 4](https://tailwindcss.com) | Interface, avec des éléments natifs : `<dialog>`, `popover`, champs de date et de couleur. |
| [`@nuxt/fonts`](https://fonts.nuxt.com) | Carlito (métriques de Calibri) et Montserrat, servies depuis le domaine du site. |
| [`pptxgenjs`](https://gitbrent.github.io/PptxGenJS/) | Export PowerPoint, chargé seulement au moment d'exporter. |
| [`@lucide/vue`](https://lucide.dev) | Icônes, embarquées dans le build. |
| [Yjs](https://yjs.dev) | Fusion des modifications simultanées d'une session à plusieurs, chargé seulement à l'ouverture d'une session. |

Aucune autre dépendance d'exécution : la validation du fichier, la mise en page, le SVG, l'encodage du lien et l'archive ZIP du skill sont écrits à la main.

### Une mise en page, trois rendus

```mermaid
flowchart LR
  F["Fichier JSON"] --> N
  L["Lien de partage"] --> N
  I["Lien d'une IA"] --> N
  N["normalizeTimeline()<br>schéma fermé"] --> T["Timeline"]
  T --> Y["layout()<br>fonction pure"]
  Y --> S["Scène de primitives<br>polygones, traits, textes"]
  S --> E["SVG de l'éditeur"]
  S --> P["Image PNG"]
  S --> X["PowerPoint<br>formes natives"]
```

- `layout()` calcule une scène de primitives à partir de la timeline et d'un style. La mesure du texte lui est injectée : canvas dans le navigateur, approximation dans les contrôles. La date du jour vient de l'appelant, ce qui garde la fonction pure.
- L'éditeur, l'image et le PowerPoint lisent la même scène : ce que l'on voit à l'écran est ce qui sort.
- La géométrie part d'une image de 1 600 px de large, soit une slide 16:9 de 960 pt : 1 px vaut 0,6 pt en pleine largeur. En PowerPoint, Carlito devient Calibri, aux métriques identiques, et la mise en page ne bouge pas.
- Chaque style doit garder un contraste de 3:1 entre un texte et ce qu'il recouvre, sur fond clair comme sur fond sombre. `pnpm check` le vérifie.

### Le format de fichier

Le JSON est le seul format accepté, et il fait l'aller-retour exact avec l'application. Les clés sont en français et le schéma est fermé : cinq types de jalon, six couleurs de phase, huit styles, cinq formes de jalon. Un schéma fermé produit une slide correcte par défaut.

```json
{
  "titre": "Refonte du portail client",
  "style": "frise",
  "libelles": { "gouvernance": "COPIL" },
  "projets": [
    {
      "code": "P1",
      "nom": "Portail client",
      "phases": [
        { "nom": "Cadrage", "debut": "2026-09-01", "fin": "2026-10-08", "couleur": "orange" },
        { "nom": "Développements", "debut": "2026-10-09", "fin": "2027-01-31", "couleur": "bleu" }
      ],
      "jalons": [
        { "date": "2026-10-08", "type": "gouvernance", "titre": "COPIL de cadrage" },
        { "date": "2027-01-31", "type": "livraison", "titre": "Mise en recette", "detail": "Environnement de recette ouvert" }
      ]
    }
  ]
}
```

Une erreur nomme le champ fautif, par exemple : `projets[2] (Migration des données) > jalons[1] > date : date invalide (AAAA-MM-JJ)`. Le menu Fichier de l'éditeur permet aussi de modifier le JSON directement.

### Le lien de partage

Forme : `/editeur#t1=<payload>`. La timeline passe par trois étapes :

1. une **forme compacte** : clés d'une lettre, dates en jours depuis le début de la période, types, couleurs et styles en indices de leur liste ;
2. une compression `deflate-raw` par l'API native [`CompressionStream`](https://developer.mozilla.org/docs/Web/API/CompressionStream) ;
3. un encodage base64url.

Pour l'exemple « Refonte du portail client », le fragment `#t1=…` fait 866 caractères. Le format est figé sous le préfixe `t1` : une valeur nouvelle s'ajoute à la fin des listes, une clé facultative peut s'ajouter, et tout changement de forme ouvrirait `t2` en gardant le décodeur `t1`. Un lien reste une entrée non fiable : il repasse par la même validation qu'un fichier, et la décompression s'arrête au-delà de 1 Mo.

Le lien qu'écrit une IA, `/editeur#json=<payload>`, saute la forme compacte : c'est le JSON du fichier, compressé en `deflate-raw` puis encodé en base64url, ce qu'une commande d'une ligne produit.

```sh
node -e "console.log('https://timeline.c-sanchez.fr/editeur#json='+require('zlib').deflateRawSync(require('fs').readFileSync('timeline.json')).toString('base64url'))"
```

### Les sessions à plusieurs

Forme du lien : `/editeur#s1=<salon>.<secret>.<empreinte>`. Il ne porte pas la timeline, et son fragment ne part jamais vers un serveur.

- Le navigateur de la personne qui partage fait autorité. Il ouvre un salon sur le relais (`relay/server.ts`), qui fait suivre les messages sans pouvoir les lire et ne stocke rien.
- Chaque participant crée des clés éphémères P-256 avec WebCrypto. L'invité vérifie la clé du propriétaire grâce à l'empreinte du lien et prouve qu'il connaît le secret de son lien (HMAC). Les deux en dérivent une clé commune (ECDH, HKDF, AES-GCM).
- Une modification d'invité part chiffrée vers le propriétaire, qui vérifie le droit, valide la timeline qui en résulte, l'applique et la rediffuse chiffrée avec la clé de session et signée (ECDSA). Exclure une personne change la clé de session.
- La session s'arrête à la fin de la durée choisie, quand le propriétaire l'arrête, ou quand il ferme son onglet : le relais lui laisse 30 s pour revenir, le temps d'un rechargement.

Le protocole n'a pas encore eu de relecture cryptographique indépendante.

### Arborescence

```
app/
├── error.vue             la page d'erreur, écrite au build dans 404.html et 500.html
├── pages/                accueil, éditeur, mes timelines, pages d'exemple, nouveautés
├── components/           canevas, panneau de propriétés, export, aperçu de slide…
├── composables/
│   ├── useTimeline.ts    document, sélection, historique, enregistrement
│   └── useSession.ts     session à plusieurs : connexion au relais, reprise, fin
└── utils/
    ├── timeline.ts       schéma fermé et validation
    ├── layout.ts         mise en page : timeline vers scène de primitives
    ├── styles.ts         les styles, palettes et contrastes
    ├── svg.ts            rendu SVG de la scène
    ├── export.ts         export PNG et PowerPoint
    ├── nouveautes.ts     le journal des nouveautés, une entrée par version
    ├── share.ts          encodage du lien de partage, lecture du lien de session
    ├── collab.ts         pont entre la timeline et le document Yjs d'une session
    ├── session.ts        clés, chiffrement et protocole d'une session
    ├── store.ts          les timelines gardées dans le navigateur
    ├── ia.ts             les instructions pour une IA, llms.txt et le skill Claude
    └── exemples.ts       les exemples des pages publiques
server/routes/            /llms.txt et /sitemap.xml, prérendus en fichiers statiques
relay/                    le relais WebSocket des sessions, son image et ses contrôles
scripts/check.ts          contrôles du modèle, de la mise en page, des nouveautés, du lien, des instructions pour une IA, du stockage et des sessions
```

Les modules de `app/utils` s'importent entre eux par chemin relatif, sans auto-import : ils s'exécutent aussi hors de Nuxt, ce qui permet à `scripts/check.ts` de tourner sans navigateur.

## Lancer en local

Prérequis : [Node.js](https://nodejs.org) ^22.22.3, ^24.15.0 ou 26 et plus (versions exigées par Nuxt 4.7), et [pnpm](https://pnpm.io).

```sh
git clone https://github.com/csanchez-jetdev/timeline.git
cd timeline
pnpm install
pnpm dev          # http://localhost:3000
```

| Commande | Effet |
|---|---|
| `pnpm dev` | Serveur de développement. |
| `pnpm generate` | Site statique dans `.output/public`. |
| `pnpm preview` | Sert le build localement. |
| `pnpm check` | Contrôles sans navigateur : modèle, contrastes de chaque style, mise en page, journal des nouveautés, aller-retour du lien, instructions pour une IA et skill, stockage, fusion et protocole des sessions. |
| `pnpm --filter timeline-relay check` | Contrôles du relais, contre un vrai serveur. |

### Héberger votre instance

Avec Docker, l'image publiée sert le site sur le port 8080 :

```sh
docker run -d -p 8080:8080 ghcr.io/csanchez-jetdev/timeline
```

Avec Docker Compose, depuis le dépôt cloné ou avec le seul fichier [`compose.yaml`](compose.yaml) :

```sh
docker compose up -d            # récupère l'image publiée
docker compose up -d --build    # construit l'image depuis les sources
```

L'image construit le site avec `pnpm generate`, puis le sert avec [Caddy](https://caddyserver.com) sous un utilisateur non privilégié. Elle ne garde aucune donnée : les timelines restent dans le navigateur, sans volume à monter. Pour le HTTPS, placez-la derrière votre reverse proxy. Les étiquettes suivent les versions (`0.3.0`, `0.3`) et `latest` désigne la dernière.

Sans Docker, le contenu de `.output/public` se sert depuis n'importe quel hébergement statique. Faites-lui renvoyer `404.html` pour une adresse inconnue et `500.html` pour une erreur du serveur, comme le fait l'image Docker.

La sitemap (`/sitemap.xml`) contient des adresses absolues : passez celle de votre instance dans `NUXT_SITE_URL` au moment du `pnpm generate`, ou en argument de build de l'image.

La mesure d'audience ([Rybbit](https://rybbit.com), sans cookie) reste désactivée tant qu'aucun identifiant de site n'est fourni au moment du `pnpm generate` (variables `NUXT_PUBLIC_RYBBIT_SITE_ID` et, pour une instance auto-hébergée, `NUXT_PUBLIC_RYBBIT_HOST`). L'image publiée n'en contient pas ; pour l'activer, construisez la vôtre en passant ces variables en arguments de build :

```sh
docker build --build-arg NUXT_PUBLIC_RYBBIT_SITE_ID=<identifiant> -t timeline .
```

#### Le relais des sessions à plusieurs

Sans relais, l'éditeur n'affiche pas « Modifier à plusieurs ». Le relais est un petit serveur Node.js, sans stockage, publié dans une seconde image :

```sh
docker run -d -p 8787:8787 -e ALLOWED_ORIGIN=https://timeline.example.org ghcr.io/csanchez-jetdev/timeline-relay
```

`ALLOWED_ORIGIN` liste les adresses du site admises, séparées par des virgules. Placez le relais derrière votre reverse proxy en HTTPS, puis construisez le site avec son adresse en `wss://` :

```sh
docker build --build-arg NUXT_PUBLIC_COLLAB_URL=wss://relais.example.org -t timeline .
```

En local, `docker compose up -d --build` construit le site avec l'adresse du relais de `compose.yaml` : les sessions fonctionnent sur `http://localhost:8080`. La page `/` du relais teste la connexion depuis un réseau donné.

La mesure remonte le chemin de la page, des événements d'usage (l'action, des comptes de projets et de jalons, le style, le format d'export) et les erreurs JavaScript imprévues, jamais le contenu d'une timeline ni le fragment qui la porte.

## Publier une version

1. Ajoutez une entrée en tête de `app/utils/nouveautes.ts`. Elle dit ce qui change pour la personne qui utilise l'outil, sans parler du code, en trois rubriques facultatives : `nouveau`, `ameliore`, `corrige`. La page `/nouveautes` l'affiche.
2. Reportez le numéro dans le champ `version` de `package.json`. `pnpm check` vérifie que les deux concordent.
3. Une fois la version sur `main`, taguez-la et publiez la release GitHub avec le texte de l'entrée :

   ```sh
   git tag v0.2.0 && git push origin v0.2.0
   gh release create v0.2.0 --title "Version 0.2.0" --notes-file notes.md
   ```

Les personnes qui suivent le dépôt sont prévenues de chaque release, et GitHub publie leur flux Atom (`/releases.atom`).

Le tag déclenche aussi le workflow `.github/workflows/image.yml`, qui publie l'image Docker sur `ghcr.io` pour amd64 et arm64. À sa première publication, le paquet est privé : passez-le une fois en public dans ses réglages (*Package settings*, *Change visibility*), sans quoi `docker pull` demande une authentification.

## Licence

[GNU AGPL v3.0](LICENSE) (`AGPL-3.0-only`).

Vous pouvez utiliser, modifier et redistribuer ce code, y compris dans un cadre commercial. En contrepartie, toute version modifiée que vous distribuez ou mettez à disposition en ligne doit rester sous la même licence, avec son code source proposé à ses utilisateurs. Si vous hébergez une version modifiée, faites pointer le lien « Code source sur GitHub » du pied de page vers votre propre dépôt.

© 2026 [csanchez-jetdev](https://github.com/csanchez-jetdev)
