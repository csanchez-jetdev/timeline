/**
 * Ce qu'une IA lit pour construire une timeline : les instructions, le message court
 * qui l'y renvoie, `/llms.txt` et le skill Claude. Une seule source : les listes
 * fermées viennent du schéma (timeline.ts), l'exemple passe la validation (check.ts).
 */
import { EXEMPLES } from './exemples.ts'
import { COULEURS, type Timeline, TYPE_LABELS, type TypeJalon, TYPES } from './timeline.ts'

/** Ce que recouvre chaque type de jalon, pour classer les jalons d'un planning existant. */
const SENS: Record<TypeJalon, string> = {
  atelier: 'réunion, atelier, lancement, rendez-vous',
  sprint_review: 'démo, revue de sprint',
  livraison: 'livraison, mise en production, rendu, date limite',
  gouvernance: 'décision, COPIL, comité, go/no-go, validation, soutenance devant un jury',
  retour: 'retour d\'utilisateurs, avis, bilan',
}

export const EXEMPLE_IA: Timeline = {
  titre: 'Refonte du site',
  sousTitre: 'Planning prévisionnel',
  libelles: { gouvernance: 'COPIL' },
  projets: [
    {
      code: 'L1',
      nom: 'Site public',
      phases: [
        { nom: 'Cadrage', debut: '2027-01-04', fin: '2027-02-12', couleur: 'orange' },
        { nom: 'Réalisation', debut: '2027-02-15', fin: '2027-05-28', couleur: 'bleu' },
        { nom: 'Recette', debut: '2027-05-31', fin: '2027-06-25', couleur: 'vert' },
      ],
      jalons: [
        { date: '2027-02-12', type: 'gouvernance', titre: 'COPIL de cadrage' },
        { date: '2027-04-09', type: 'sprint_review', titre: 'Démo du parcours' },
        { date: '2027-06-30', type: 'livraison', titre: 'Mise en ligne', detail: 'Bascule le soir, site figé la veille' },
      ],
    },
    {
      code: 'L2',
      nom: 'Contenus',
      phases: [
        { nom: 'Rédaction', debut: '2027-02-15', fin: '2027-04-30', couleur: 'violet' },
        { nom: 'Migration', debut: '2027-05-03', fin: '2027-06-18', couleur: 'bleu' },
      ],
      jalons: [{ date: '2027-03-10', type: 'atelier', titre: 'Atelier éditorial' }],
    },
  ],
}

const F = '```'
const ADRESSE = 'ADRESSE_DU_SITE'
// Le JSON indenté, chaque phase et chaque jalon sur une ligne (les objets sans objet ni liste dedans).
const compact = (t: Timeline) => JSON.stringify(t, null, 2)
  .replace(/\{[^{}[\]]*\}/g, o => JSON.stringify(JSON.parse(o)).replace(/":/g, '": ').replace(/,"/g, ', "'))

/**
 * Les instructions complètes. `origin` : l'adresse du site (`https://…`), écrite dans
 * les commandes du lien ; null pour `/llms.txt`, dont l'IA connaît l'adresse.
 */
export function instructions(origin: string | null) {
  const site = origin ?? ADRESSE
  const union = (list: readonly string[]) => list.map(v => `"${v}"`).join(' | ')
  return `Ces instructions servent à construire une timeline pour Timeline${origin ? ` (${origin})` : ''}, un outil qui dessine le planning d'un projet sur une slide : des projets en lignes, des phases en barres, des jalons datés. Ton travail : recueillir le planning auprès de la personne, puis lui rendre un fichier JSON que Timeline ouvre tel quel.

Réponds dans la langue de la personne. Dans le JSON, les clés et les valeurs des listes fermées restent telles quelles, en français, parce que Timeline refuse toute autre valeur ; les textes (titres, noms) sont dans la langue de la personne.

## Recueillir le planning

Si la personne n'a pas encore dit d'où elle part, demande-lui si elle a déjà un planning (tableur, export MS Project ou Jira, capture d'un Gantt, slide, mail) ou si elle part de zéro.

- **Planning existant** : convertis-le dans le modèle ci-dessous. Pose des questions seulement sur ce qui manque ou reste ambigu, puis dis en une phrase ce que tu as regroupé ou laissé de côté.
- **Départ de zéro** : pose trois ou quatre questions par message, l'essentiel d'abord (le titre, la période, les lignes : projets, lots, équipes ou chantiers), puis les phases et les jalons de chaque ligne.

Chaque date, chaque phase et chaque jalon viennent de la personne ou de son planning, parce qu'un élément inventé passe pour vrai sur la slide. Si une étape semble manquer (une recette, des corrections), propose-la et ajoute-la seulement si la personne accepte. Une date exacte reste telle quelle, même un week-end. Pour une date approximative, choisis un jour ouvré précis et dis lequel : « mi-mars » devient le 15 mars ou le jour ouvré le plus proche ; un mois seul (« de janvier à avril ») commence à son premier jour ouvré et finit à son dernier ; une semaine (« S12 », semaine ISO de l'année en cours sauf mention contraire) commence son lundi et finit son vendredi.

Une slide reste lisible avec 8 lignes au plus et des titres de jalon d'environ 25 caractères. Au-delà, propose de regrouper des lignes ou de faire plusieurs timelines. Le reste d'un jalon va dans \`detail\`, qui ne se dessine pas : il s'affiche au survol et part dans les notes de la slide PowerPoint.

Donne la même couleur aux phases de même nature d'une ligne à l'autre (cadrage, réalisation, recette…), parce que la couleur sert de repère sur la slide.

L'apparence (style, couleur de fond, forme et couleur des jalons, éléments affichés) se choisit dans Timeline, sur des aperçus : laisse-la hors du JSON, et dis-le à la personne si elle la demande. Les couleurs de phase et \`libelles\`, le vocabulaire du projet, vont dans le JSON.

## Le modèle

${F}ts
interface Timeline {
  titre: string
  sousTitre?: string
  // À donner seulement si la personne veut une fenêtre précise (un trimestre, une année scolaire) ; toutes les dates y tiennent alors.
  // Sans elle, la timeline va du premier au dernier mois touché.
  periode?: { debut: string, fin: string }
  // Renomme un type de jalon pour cette timeline, dans la légende : { "gouvernance": "COPIL" }.
  libelles?: { [type in TypeJalon]?: string }
  // Une ligne par projet, dans l'ordre d'affichage.
  projets: Projet[]
}
interface Projet {
  code?: string // court, affiché devant le nom : "P1", "Lot 2"
  nom: string
  phases: Phase[]
  jalons: Jalon[]
}
interface Phase {
  nom: string
  debut: string
  fin?: string // après debut ; sans fin, la phase court jusqu'au bout de la période (exploitation, maintenance)
  couleur: Couleur
}
interface Jalon {
  date: string
  type: TypeJalon
  titre?: string // dessiné sur la slide, à garder court
  detail?: string // au survol et dans les notes de la slide
}
type TypeJalon = ${union(TYPES)}
type Couleur = ${union(COULEURS)}
${F}

- Toutes les dates s'écrivent \`AAAA-MM-JJ\`.
- Une phase a une durée ; un élément qui n'a qu'une date (une échéance sans début) est un jalon.
- Deux phases d'une même ligne peuvent se chevaucher : Timeline les affiche l'une sous l'autre.
- Toute clé absente du modèle est refusée.

Les types de jalon, avec leur libellé dans la légende et ce qu'ils recouvrent :

${TYPES.map(t => `- \`${t}\` (« ${TYPE_LABELS[t]} ») : ${SENS[t]}`).join('\n')}

## Rendre la timeline

Dès que tu connais le titre, les lignes et les dates de leurs phases et jalons, rends le JSON sans chercher d'autres détails : la personne complétera dans Timeline. Rends-le en entier, dans un seul bloc de code JSON, sans commentaire à l'intérieur (le JSON n'en accepte pas). Puis choisis le cas qui s'applique.

**Avec exécution de code** (bac à sable, terminal) : écris le JSON dans \`timeline.json\`, puis lance l'une de ces commandes. Elle affiche le lien qui ouvre la timeline dans Timeline.

${F}sh
python3 -c "import base64,zlib;c=zlib.compressobj(9,zlib.DEFLATED,-15);d=open('timeline.json','rb').read();print('${site}/editeur#json='+base64.urlsafe_b64encode(c.compress(d)+c.flush()).decode().rstrip('='))"
${F}

${F}sh
node -e "console.log('${site}/editeur#json='+require('zlib').deflateRawSync(require('fs').readFileSync('timeline.json')).toString('base64url'))"
${F}
${origin ? '' : `
Dans ces commandes, remplace \`${ADRESSE}\` par l'adresse d'où vient ce fichier, sans \`/llms.txt\` (par exemple \`https://timeline.c-sanchez.fr\`).
`}
Donne le lien à la personne : il ouvre la timeline dans son navigateur, qui en garde une copie. Si tes commandes s'exécutent sur l'ordinateur de la personne (agent de code dans son terminal, comme Claude Code ou Codex), ouvre aussi le lien dans son navigateur : \`open\` sous macOS, \`xdg-open\` sous Linux, \`start ""\` sous Windows, l'adresse entre guillemets. Le fichier \`timeline.json\` s'ouvre aussi dans Timeline : Créer une timeline, puis Importer un fichier.

**Sans exécution de code** : rends le JSON seul. Le lien n'existe qu'à la sortie de la commande, parce qu'un lien encodé de tête est abîmé et ne s'ouvre pas. Dis à la personne de copier le JSON puis, dans Timeline, de cliquer sur Créer une timeline, Avec une IA, et de le coller.

## Corriger une erreur

Timeline valide le JSON et nomme le champ fautif, par exemple \`projets[1] (Contenus) > jalons[0] > date : date invalide (AAAA-MM-JJ)\` ; les indices partent de 0. Si la personne te renvoie une telle erreur, corrige ce champ et rends de nouveau le JSON en entier.

## Exemple

${F}json
${compact(EXEMPLE_IA)}
${F}
`
}

/** Le message à coller dans une IA qui lit le web. */
export const messageCourt = (origin: string) =>
  `Aide-moi à créer la timeline de mon projet avec Timeline. Lis d'abord ses instructions : ${origin}/llms.txt`

/**
 * `/llms.txt` (llmstxt.org) : un titre, un résumé en citation, les instructions, puis
 * les pages en liens Markdown relatifs (le contrôle Lighthouse exige au moins un lien).
 */
export const llmsTxt = () => `# Timeline

> Éditeur de timelines de projet qui tiennent sur une slide : projets en lignes, phases, jalons datés, export PowerPoint, Google Slides et PNG. Tout tourne dans le navigateur, sans compte. Ce fichier dit à une IA comment construire une timeline avec une personne et l'ouvrir dans l'outil.

${instructions(null)}
## Pages du site

- [Accueil](/) : présentation de l'outil
- [Éditeur](/editeur) : crée une timeline ou importe un fichier JSON
${EXEMPLES.map(e => `- [${e.titre}](/exemples/${e.slug}) : exemple pour ${e.public.toLowerCase()}`).join('\n')}
- [Nouveautés](/nouveautes) : journal des versions
`

/** La description du skill : 200 caractères au plus, la limite de claude.ai. */
export const SKILL_DESCRIPTION = 'Crée une timeline de projet (phases, jalons, slide) pour l\'outil Timeline, par entretien ou à partir d\'un planning existant, et rend le JSON et le lien qui l\'ouvre. Pour planning, frise, roadmap.'

/** Le skill Claude : un dossier `timeline/` et son SKILL.md, dans un ZIP comme l'exige claude.ai. */
export const skillZip = (origin: string) => zip({
  'timeline/': '',
  'timeline/SKILL.md': `---\nname: timeline\ndescription: ${SKILL_DESCRIPTION}\n---\n\n# Timeline\n\n${instructions(origin)}`,
})

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1
  return n >>> 0
})
export function crc32(bytes: Uint8Array) {
  let c = ~0
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 255]! ^ (c >>> 8)
  return ~c >>> 0
}

/** Des champs entiers en petit-boutiste, sur 2 ou 4 octets. */
function le(fields: [number, 2 | 4][]) {
  const out = new Uint8Array(fields.reduce((n, [, size]) => n + size, 0))
  const view = new DataView(out.buffer)
  let i = 0
  for (const [v, size] of fields) {
    if (size === 2) view.setUint16(i, v, true)
    else view.setUint32(i, v, true)
    i += size
  }
  return out
}

/**
 * Une archive ZIP sans compression (méthode « stored »), assez pour un skill de
 * quelques Ko. Un chemin qui finit par `/` est un dossier.
 */
export function zip(files: Record<string, string>): Blob {
  const enc = new TextEncoder()
  const local: Uint8Array[] = []
  const central: Uint8Array[] = []
  let offset = 0
  for (const [path, text] of Object.entries(files)) {
    const name = enc.encode(path)
    const data = enc.encode(text)
    // Version 2.0, noms en UTF-8 (drapeau 0x800), sans compression, daté du 1er janvier 1980.
    const common: [number, 2 | 4][] = [[20, 2], [0x800, 2], [0, 2], [0, 2], [33, 2], [crc32(data), 4], [data.length, 4], [data.length, 4], [name.length, 2], [0, 2]]
    const head = le([[0x04034B50, 4], ...common])
    local.push(head, name, data)
    // Créé par la version 2.0 ; sans commentaire ; attribut « dossier » (0x10) pour un dossier.
    central.push(le([[0x02014B50, 4], [20, 2], ...common, [0, 2], [0, 2], [0, 2], [path.endsWith('/') ? 0x10 : 0, 4], [offset, 4]]), name)
    offset += head.length + name.length + data.length
  }
  const size = central.reduce((n, p) => n + p.length, 0)
  const count = Object.keys(files).length
  const end = le([[0x06054B50, 4], [0, 2], [0, 2], [count, 2], [count, 2], [size, 4], [offset, 4], [0, 2]])
  return new Blob([...local, ...central, end] as BlobPart[], { type: 'application/zip' })
}
