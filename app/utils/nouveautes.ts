/**
 * Le journal des nouveautés, de la version la plus récente à la plus ancienne, affiché par
 * la page /nouveautes. Une entrée se lit sans connaître le code : elle dit ce qui change
 * pour la personne qui utilise l'outil. Publier une version : voir le README.
 */
export interface Version {
  version: string
  /** Date de publication, AAAA-MM-JJ. */
  date: string
  nouveau?: string[]
  ameliore?: string[]
  corrige?: string[]
  /** Une courte vidéo de la version, servie depuis `public/` ; `alt` la décrit pour qui ne la voit pas. */
  video?: { src: string, poster: string, alt: string }
}

export const NOUVEAUTES: Version[] = [
  {
    version: '0.9.0',
    date: '2026-12-17',
    nouveau: [
      'Placez aussi le nom d\'une phase : glissez-le dans sa flèche, au-dessus ou en dessous de la bande, à gauche, au centre ou à droite de la phase, puis décalez-le au jour près. Au-dessus ou en dessous, il reste contre sa flèche dès que la place est libre. Les propriétés de la phase offrent les mêmes choix, et Automatique le remet dans sa flèche s\'il y tient.',
    ],
    ameliore: [
      'Pour déplacer une phase, glissez sa flèche : glisser son nom le place désormais.',
    ],
  },
  {
    version: '0.8.0',
    date: '2026-12-17',
    nouveau: [
      'Placez vous-même le libellé d\'un jalon : glissez son texte, il se cale sur la place la plus proche, au-dessus ou en dessous de la bande, à gauche, au centre ou à droite de son trait. Les propriétés du jalon offrent les mêmes choix sous Libellé, et Automatique rend le placement à Timeline.',
    ],
    ameliore: [
      'Pour changer la date d\'un jalon, glissez son symbole : glisser son texte place désormais son libellé.',
    ],
  },
  {
    version: '0.7.0',
    date: '2026-12-17',
    nouveau: [
      'Dupliquez un projet, une phase ou un jalon avec Dupliquer, dans le menu du clic droit, ou avec ⌘D (Ctrl+D sous Windows). La copie d\'un projet se place juste dessous, celle d\'une phase à sa suite, celle d\'un jalon à la même date.',
    ],
    ameliore: [
      'Le nom d\'une phase trop courte pour lui passe au-dessus ou en dessous de la bande, aligné sur le début de la phase, au lieu de disparaître avec une alerte. Saisissez-le pour déplacer la phase.',
    ],
  },
  {
    version: '0.6.1',
    date: '2026-12-15',
    ameliore: [
      'Les bibliothèques dont dépend Timeline sont à jour, correctifs de sécurité compris.',
    ],
  },
  {
    version: '0.6.0',
    date: '2026-12-15',
    nouveau: [
      'Affichez ou masquez la date d\'un seul jalon, avec la case Afficher la date de ses propriétés. Dans les réglages, Dates sous les jalons reste la règle pour tous les autres.',
      'Affichez l\'année sur chaque mois, avec la case Année sur chaque mois des réglages. Sur une longue période, elle passe sous le nom du mois.',
    ],
    ameliore: [
      'Les mois abrégés se lisent sans hésiter : JUIL. au lieu de JUI., SEPT. au lieu de SEP.',
      'Une adresse qui n\'existe pas, ou une erreur, affiche une page qui vous ramène à l\'accueil.',
    ],
  },
  {
    version: '0.5.0',
    date: '2026-12-02',
    video: {
      src: '/nouveautes/0.5.0.mp4',
      poster: '/nouveautes/0.5.0.webp',
      alt: 'Dans l\'éditeur, les pointeurs nommés de deux invités arrivent sur la timeline et la modifient en même temps. La session démarre depuis Exporter, puis Modifier à plusieurs, qui donne les liens à copier. Deux fenêtres côte à côte montrent chaque modification aussitôt de l\'autre côté. Une modification se chiffre dans le navigateur, passe par le relais qui ne voit que du texte chiffré, et se déchiffre chez chaque invité.',
    },
    nouveau: [
      'Modifiez une timeline à plusieurs, en direct. Dans Exporter, Modifier à plusieurs crée deux liens, Peut modifier et Lecture seule, valables pour la durée choisie, de 30 minutes à 4 heures.',
      'Chacun voit aussitôt les modifications des autres, leur pointeur et ce qu\'ils ont sélectionné, sous le nom qu\'ils ont choisi.',
      'La timeline reste dans votre navigateur : les modifications passent par un relais qui ne voit que des messages chiffrés. Les personnes invitées ne gardent rien, sauf la copie qu\'elles ajoutent à leurs timelines.',
      'Retirez une personne de la session, ou remplacez un lien pour qu\'il ne fasse plus entrer personne.',
    ],
  },
  {
    version: '0.4.0',
    date: '2026-12-02',
    video: {
      src: '/nouveautes/0.4.0.mp4',
      poster: '/nouveautes/0.4.0.webp',
      alt: 'Un planning en tableur, avec des semaines et des dates approximatives, devient une timeline. Une IA demande les dates qui manquent et rend le JSON, collé dans Nouvelle timeline. Un agent de code donne un lien qui ouvre la timeline dans l\'éditeur.',
    },
    nouveau: [
      'Créez une timeline avec une IA. Dans Nouvelle timeline, choisissez Avec une IA et copiez le message proposé dans ChatGPT, Claude, Le Chat ou une autre IA : elle vous pose ses questions ou reprend votre planning existant, puis vous rend un JSON à coller.',
      'Une IA qui exécute du code vous donne aussi un lien qui ouvre directement la timeline dans l\'éditeur.',
      'Avec Claude, un skill à télécharger lui apprend à faire vos timelines, sans copier de message. Les instructions pour une IA sont aussi publiées à l\'adresse /llms.txt.',
    ],
    ameliore: [
      'L\'assistant de création importe un fichier JSON de Timeline, ou rendu par une IA. Si le fichier contient une erreur, le message nomme le champ à corriger.',
    ],
  },
  {
    version: '0.3.0',
    date: '2026-11-29',
    nouveau: [
      'Des phases en parallèle : deux phases qui se chevauchent dans un projet s\'affichent l\'une sous l\'autre, au lieu de se recouvrir. Glissez sur une partie vide de la ligne pour en dessiner une.',
    ],
  },
  {
    version: '0.2.0',
    date: '2026-11-27',
    nouveau: [
      'Deux styles de plus : Gantt, en blocs sur des lignes zébrées, et Roadmap, aux couleurs vives et aux barres arrondies.',
      'Plusieurs timelines gardées dans ce navigateur, sur la page Mes timelines : les ouvrir, les dupliquer, les supprimer.',
      'Un assistant de création : partir d\'une page vide ou d\'un exemple, puis choisir le titre, la période et le style.',
      'Un menu au clic droit sur la timeline : ajouter un jalon ou un projet, renommer, monter, descendre, supprimer, annuler.',
      'Un projet s\'ajoute depuis la ligne sous la timeline, et un double-clic sur un élément le renomme.',
      'Une visite guidée de l\'éditeur et un menu Aide.',
      'Un sixième exemple, les vacances en famille, avec des types de jalon renommés : Sortie, Trajet, Date limite.',
    ],
    ameliore: [
      'Un seul menu Exporter réunit les exports, le lien de partage et le fichier JSON.',
      'Les menus affichent leurs raccourcis clavier.',
      'Les réglages de la timeline se rangent en deux parties, Paramètres et Apparence, et le panneau Propriétés se masque depuis son en-tête.',
      'Un fil d\'Ariane dans la barre de l\'éditeur ramène à Mes timelines.',
      'L\'accueil part de votre usage : un exemple par besoin, les gestes de l\'éditeur filmés, les styles, la slide à télécharger et le lien de partage.',
    ],
    corrige: [
      'Le menu des styles de l\'éditeur dépassait du bas de l\'écran.',
    ],
  },
  {
    version: '0.1.0',
    date: '2026-11-26',
    nouveau: [
      'Un éditeur de timelines de projet : des projets en lignes, des phases en flèches, des jalons datés, modifiés directement sur le dessin.',
      'Trois exports : une image PNG, un PowerPoint aux formes modifiables, et le même fichier à importer dans Google Slides.',
      'Six styles, choisis sur des aperçus de votre propre timeline. Le fond est libre, et les types de jalon se renomment.',
      'Une échelle au mois, ou au jour quand la période dure deux mois au plus, avec les week-ends masquables.',
      'Une alerte quand un libellé deviendrait trop petit pour être lu sur la slide.',
      'Un lien de partage qui contient toute la timeline, et un fichier JSON pour la garder.',
      'Cinq exemples à ouvrir dans l\'éditeur : projet client, projet étudiant, roadmap produit, déménagement, congés d\'équipe.',
    ],
  },
]
