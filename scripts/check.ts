/**
 * Contrôles du modèle, du lien, de la mise en page et du stockage, sans navigateur :
 *
 *   node scripts/check.ts
 *
 * Sort en erreur au premier contrôle qui rate.
 */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import * as Y from 'yjs'
import { createBridge, read } from '../app/utils/collab.ts'
import { createGuest, createOwner, type GuestSession, type Owner, pairKey, type Person, seal } from '../app/utils/session.ts'
import { layout, SLIDE_WIDTH } from '../app/utils/layout.ts'
import { deflateRawSync, crc32 as zlibCrc32 } from 'node:zlib'
import { EXEMPLE_IA, instructions, llmsTxt, SKILL_DESCRIPTION, skillZip } from '../app/utils/ia.ts'
import { decodeTimeline, encodeTimeline, fromBase64url, HASH_PREFIX, JSON_PREFIX, parseLink, toBase64url } from '../app/utils/share.ts'
import { contrast } from '../app/utils/styles.ts'
import { create, DRAFT_KEY, list, load, migrate, remove, save } from '../app/utils/store.ts'
import { sameRef } from '../app/utils/svg.ts'
import { EXEMPLE, EXEMPLES } from '../app/utils/exemples.ts'
import { NOUVEAUTES } from '../app/utils/nouveautes.ts'
import pkg from '../package.json' with { type: 'json' }
import { type Alignement, ALIGNEMENTS, bounds, type Cote, COTES, COULEURS, fromDay, isDate, normalizeTimeline, type Phase, STYLES, type Timeline, TimelineError, toDay, TYPES } from '../app/utils/timeline.ts'

const clone = <T>(v: T): T => structuredClone(v)
const TODAY = '2026-11-25'
// Toutes les options à la fois : fond sombre, titre dans l'image, dates masquées, repère du jour.
const complet: Timeline = { ...clone(EXEMPLE), sousTitre: 'Comité du 25/11', fond: '#1f2d5c', affichage: { aujourdhui: true, titre: true, dates: false, weekends: false, annees: true }, libelles: { gouvernance: 'COPIL', sprint_review: 'Sprint review' }, marques: { atelier: { forme: 'triangle' }, gouvernance: { couleur: 'bleu', forme: 'etoile' }, livraison: { forme: 'carre' }, retour: { couleur: 'violet' } } }
// Un jalon affiche sa date malgré la règle, un autre porte la même valeur qu'elle ; un troisième place son libellé.
Object.assign(complet.projets[0]!.jalons[0]!, { afficherDate: true })
Object.assign(complet.projets[0]!.jalons[1]!, { afficherDate: false })
Object.assign(complet.projets[0]!.jalons[3]!, { cote: 'haut', alignement: 'droite' })
// Deux noms de phase placés : l'un centré dans sa flèche, l'autre sous la bande, trois jours avant la fin de sa phase.
Object.assign(complet.projets[1]!.phases[0]!, { alignement: 'centre' })
Object.assign(complet.projets[2]!.phases[0]!, { cote: 'bas', alignement: 'droite', decalage: -3 })
const rejects = (raw: unknown, expected: string) =>
  assert.throws(() => normalizeTimeline(raw), (e: unknown) => e instanceof TimelineError && e.message === expected, expected)

// Le modèle : les exemples passent tels quels, une erreur nomme le champ fautif.
for (const e of EXEMPLES) assert.deepEqual(normalizeTimeline(clone(e.timeline)), e.timeline, e.slug)
{
  const t = clone(EXEMPLE) as any
  t.projets[2].jalons[1].date = '2026-02-30'
  rejects(t, 'projets[2] (Migration des données) > jalons[1] > date : date invalide (AAAA-MM-JJ)')
  t.projets[2].jalons[1].date = '2027-12-01'
  rejects(t, 'projets[2] (Migration des données) : le 01/12/2027 sort de la période, à élargir')
  t.projets[2].jalons[1] = { date: '2026-12-07', titel: 'faute' }
  rejects(t, 'projets[2] (Migration des données) > jalons[1] > titel : champ inconnu (attendus : date, type, titre, detail, afficherDate, cote, alignement)')
  t.projets[2].jalons[1] = { date: '2026-12-07', cote: 'gauche' }
  rejects(t, 'projets[2] (Migration des données) > jalons[1] > cote : valeur inconnue (attendues : haut, bas)')
  rejects({ projets: [{ nom: 'A', phases: [{ nom: 'X', debut: '2026-01-01', couleur: 'rouge' }] }] },
    'projets[0] (A) > phases[0] > couleur : valeur inconnue (attendues : bleu, orange, vert, violet, gris, vert_clair)')
  rejects({ projets: [{ nom: 'A', phases: [{ nom: 'X', debut: '2026-01-01', cote: 'dedans' }] }] },
    'projets[0] (A) > phases[0] > cote : valeur inconnue (attendues : haut, bas)')
  rejects({ projets: [{ nom: 'A', phases: [{ nom: 'X', debut: '2026-01-01', decalage: 1.5 }] }] },
    'projets[0] (A) > phases[0] > decalage : nombre entier de jours attendu')
  assert.equal(normalizeTimeline({ projets: [{ nom: 'A', phases: [{ nom: 'X', debut: '2026-01-01', decalage: 0 }] }] }).projets[0]!.phases[0]!.decalage, undefined)
}
assert.deepEqual(normalizeTimeline(clone(complet)), complet)
rejects({ fond: 'bleu', projets: [] }, 'fond : couleur attendue (#rrggbb)')
rejects({ affichage: { legend: false }, projets: [] }, 'affichage > legend : champ inconnu (attendus : aujourdhui, legende, titre, dates, weekends, annees)')
rejects({ affichage: { dates: 'non' }, projets: [] }, 'affichage > dates : vrai ou faux attendu')
assert.equal(normalizeTimeline({ affichage: {}, projets: [] }).affichage, undefined)
rejects({ libelles: { jalon: 'X' }, projets: [] }, 'libelles > jalon : champ inconnu (attendus : atelier, sprint_review, livraison, gouvernance, retour)')
assert.equal(normalizeTimeline({ libelles: { atelier: ' ' }, projets: [] }).libelles, undefined)
rejects({ marques: { gouvernance: { forme: 'drapeau' } }, projets: [] }, 'marques > gouvernance > forme : valeur inconnue (attendues : losange, rond, carre, triangle, etoile)')
rejects({ marques: { gouvernance: { teinte: 'bleu' } }, projets: [] }, 'marques > gouvernance > teinte : champ inconnu (attendus : couleur, forme)')
assert.equal(normalizeTimeline({ marques: { atelier: {} }, projets: [] }).marques, undefined)
// Un type renommé l'est dans la légende ; deux types au même jalon partagent une entrée.
{
  const legende = (t: Timeline) => layout(t, { measure: (s: string) => s.length * 7 }).scene.flatMap(p => (p.t === 'text' && !p.ref && !p.halo ? p.lines.map(l => l.text) : []))
  assert.ok(legende(EXEMPLE).includes('Rendez-vous ou atelier, démo'))
  const renomme = legende({ ...EXEMPLE, libelles: { gouvernance: 'COPIL', sprint_review: 'Sprint review' } })
  assert.ok(renomme.includes('COPIL') && renomme.includes('Rendez-vous ou atelier, Sprint review'), renomme.join(' | '))
  // Une forme propre à un type le sépare dans la légende, et change son dessin partout.
  const etoile: Timeline = { ...EXEMPLE, marques: { sprint_review: { forme: 'etoile', couleur: 'orange' } } }
  assert.ok(legende(etoile).includes('Rendez-vous ou atelier') && legende(etoile).includes('Démo'), legende(etoile).join(' | '))
  const branches = (t: Timeline) => layout(t, { measure: (s: string) => s.length * 7 }).scene.filter(p => p.t === 'poly' && p.points.length === 10).length
  const demos = EXEMPLE.projets.flatMap(p => p.jalons).filter(j => j.type === 'sprint_review').length
  assert.equal(branches(EXEMPLE), 0)
  assert.equal(branches(etoile), demos + 1)
}
// Valeurs par défaut et champs vides retirés.
assert.deepEqual(
  normalizeTimeline({ projets: [{ nom: ' A ', jalons: [{ date: '2026-01-05', titre: '' }] }] }),
  { titre: 'Sans titre', projets: [{ nom: 'A', phases: [], jalons: [{ date: '2026-01-05', type: 'atelier' }] }] },
)
// En session, la saisie en cours passe telle quelle.
assert.deepEqual(
  normalizeTimeline({ titre: '', fond: '#ABCDEF', projets: [{ nom: 'A ', jalons: [{ date: '2026-01-05', titre: '' }] }] }, { live: true }),
  { titre: '', fond: '#ABCDEF', projets: [{ nom: 'A ', phases: [], jalons: [{ date: '2026-01-05', type: 'atelier', titre: '' }] }] },
)

console.log('modèle : ok')

// La mise en page, avec une mesure de texte approchée (pas de canvas dans Node).
const measure = (text: string, weight: number, size: number) => text.length * size * (weight >= 600 ? 0.56 : 0.5)
// Les congés sur fond sombre : les numéros des jours aussi doivent se lire.
const congesSombre: Timeline = { ...EXEMPLES.find(e => e.slug === 'conges-equipe')!.timeline, fond: '#1f2d5c' }
// Deux phases en parallèle des développements du portail : la seconde prend le relais le jour où la première finit.
const paralleles = clone(EXEMPLE)
paralleles.projets[0]!.phases.push(
  { nom: 'Accompagnement', debut: '2026-11-02', fin: '2027-01-29', couleur: 'violet' },
  { nom: 'Formation', debut: '2027-01-29', fin: '2027-03-31', couleur: 'vert' },
)
// Deux phases d'une semaine aux noms trop longs pour leur flèche : l'une sur la première piste, l'autre en parallèle.
const nomsLongs = clone(EXEMPLE)
nomsLongs.projets[1]!.phases.push(
  { nom: 'Étude de faisabilité technique', debut: '2026-09-14', fin: '2026-09-18', couleur: 'gris' },
  { nom: 'Revue de sécurité applicative', debut: '2026-11-09', fin: '2026-11-13', couleur: 'violet' },
)
// « En attente » prolongé sur le début de « Migration », qui passe sur une seconde piste : son nom placé en
// dessous se pose contre sa flèche, dans la piste libre ; celui d'« Analyse », au-dessus, sort de la bande.
const sousSaPhase = clone(EXEMPLE)
Object.assign(sousSaPhase.projets[2]!.phases[1]!, { debut: '2026-11-10', fin: '2026-12-12', cote: 'bas' })
Object.assign(sousSaPhase.projets[2]!.phases[0]!, { cote: 'haut', alignement: 'centre' })
const cas: [string, Timeline][] = [...EXEMPLES.map((e): [string, Timeline] => [e.slug, e.timeline]), ['complet', complet], ['conges-sombre', congesSombre], ['paralleles', paralleles], ['noms-longs', nomsLongs], ['sous-sa-phase', sousSaPhase]]
for (const [name, t] of cas) for (const style of STYLES) {
  for (const width of [SLIDE_WIDTH, SLIDE_WIDTH * 2]) {
    const l = layout(t, { measure, style, width, today: TODAY })
    const where = `${name} ${style} ${width}`
    assert.deepEqual(l.warnings, [], `${where} : avertissements`)
    // Tout texte se lit à 3:1 au moins, contre la forme qu'il recouvre ou contre le fond.
    for (const p of l.scene) {
      if (p.t !== 'text') continue
      const under = !p.halo && p.ref && (p.ref.kind === 'phase' || p.anchor === 'middle')
        ? l.scene.find(q => (q.t === 'poly' || q.t === 'rect') && sameRef(q.ref, p.ref))
        : undefined
      for (const line of p.lines) {
        // Sinon, la ligne de projet teintée sous le texte (grille zébrée), ou le fond.
        const band = l.scene.find(q => q.t === 'rect' && !q.ref && q.fill !== 'none' && line.y > q.y && line.y < q.y + q.h)
        const ground = under && 'fill' in under ? under.fill : band && 'fill' in band ? band.fill : l.background
        assert.ok(contrast(line.color, ground) >= 3, `${where} : « ${line.text} » à ${contrast(line.color, ground).toFixed(2)}:1`)
        if (p.halo) assert.equal(p.halo, ground, `${where} : halo de « ${line.text} » d'une autre couleur que le fond`)
      }
    }
    // Une boîte par libellé de jalon, dans l'ordre de leurs traits, puis une par nom de phase posé hors de sa flèche.
    const box = (p: Extract<typeof l.scene[number], { t: 'text' }>) => {
      const w = Math.max(...p.lines.map(line => measure(line.text, line.weight, line.size)))
      const left = p.anchor === 'middle' ? p.x - w / 2 : p.anchor === 'start' ? p.x : p.x - w
      return { left, right: left + w, top: p.lines[0]!.y - 12.5, bottom: p.lines.at(-1)!.y + 3.5 }
    }
    const stems = l.scene.filter(p => p.t === 'line' && p.width === 1.3) as { x1: number, y1: number, y2: number }[]
    assert.equal(l.scene.filter(p => p.t === 'text' && p.tip).length, stems.length, `${where} : un trait par libellé`)
    const labels = [
      ...l.scene.flatMap(p => (p.t === 'text' && p.tip ? [box(p)] : [])),
      ...l.scene.flatMap(p => (p.t === 'text' && p.halo && p.ref?.kind === 'phase' ? [box(p)] : [])),
    ]
    labels.forEach((a, i) => labels.slice(i + 1).forEach((b) => {
      assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, `${where} : libellés qui se chevauchent`)
    }))
    stems.forEach((s, i) => labels.forEach((b, j) => {
      if (i === j) return
      const [y1, y2] = [Math.min(s.y1, s.y2), Math.max(s.y1, s.y2)]
      assert.ok(s.x1 < b.left || s.x1 > b.right || y2 <= b.top || y1 >= b.bottom, `${where} : un trait traverse un libellé`)
    }))
    // L'échelle croît avec les jours, et une abscisse redonne sa date.
    const { debut, fin } = bounds(t)
    let prev = -Infinity
    for (let d = toDay(debut); d <= toDay(fin); d++) {
      const s = fromDay(d)
      // Un week-end masqué n'a pas de largeur : le bloc « échelle au jour » le vérifie à part.
      if (l.x(s, 1) === l.x(s, 0)) continue
      assert.ok(l.x(s) > prev, `x() croissante au ${s}`)
      assert.equal(l.dateAt(l.x(s)), s)
      prev = l.x(s)
    }
  }
}
// Le titre dans l'image descend les lignes sans toucher à l'échelle du temps.
{
  const sans = layout(EXEMPLE, { measure })
  const avec = layout({ ...EXEMPLE, affichage: { titre: true } }, { measure })
  assert.ok(avec.y0 > 0 && avec.rows[0]!.top === sans.rows[0]!.top + avec.y0)
  assert.equal(avec.x(TODAY), sans.x(TODAY))
}
// Le repère du jour : un trait en tirets dans la période, rien hors de la période.
{
  const t = { ...EXEMPLE, affichage: { aujourdhui: true, legende: false } }
  const repere = (today: string) => layout(t, { measure, today }).scene.filter(p => p.t === 'line' && p.dash === '6 4').length
  assert.equal(repere(TODAY), 1)
  assert.equal(repere('2030-01-01'), 0)
}
// L'échelle au jour : jusqu'à deux mois, les mois au-dessus et un numéro par jour ; au-delà, les mois seuls.
{
  const entete = (t: Timeline) => layout(t, { measure }).scene.flatMap(p => (p.t === 'text' && !p.ref && !p.halo ? p.lines.map(l => l.text) : []))
  const courte = normalizeTimeline({ periode: { debut: '2026-12-21', fin: '2027-01-06' }, projets: [{ nom: 'A', phases: [{ nom: 'Congés', debut: '2026-12-23', fin: '2026-12-31' }] }] })
  const jours = entete(courte)
  for (const s of ['DÉCEMBRE 2026', 'JANVIER 2027', '21', '26', '31', '1', '6']) assert.ok(jours.includes(s), `échelle au jour : « ${s} » absent de ${jours.join(' | ')}`)
  const l = layout(courte, { measure })
  assert.equal(l.x('2026-12-21', 0), l.x0)
  assert.ok(Math.abs(l.x('2027-01-06', 1) - l.x1) < 1e-6)
  assert.ok(!entete(EXEMPLE).includes('15'), 'projet client : échelle au mois')
  // Week-ends masqués : plus de colonne, une fin de dimanche tombe sur le début du lundi.
  const ouvres = { ...courte, affichage: { weekends: false } }
  assert.ok(!entete(ouvres).includes('26') && !entete(ouvres).includes('27') && entete(ouvres).includes('28'))
  const o = layout(ouvres, { measure })
  assert.equal(o.x('2026-12-27', 1), o.x('2026-12-28', 0))
  assert.ok(o.x('2026-12-28', 1) > o.x('2026-12-28', 0))
  assert.equal(o.dateAt(o.x('2026-12-26', 0)), '2026-12-28')
  assert.equal(o.dateAt(o.x1 + 50), '2027-01-06')
  // Une période faite d'un seul week-end garde ses deux colonnes.
  const samedi = layout({ ...ouvres, periode: { debut: '2026-12-26', fin: '2026-12-27' }, projets: [] }, { measure })
  assert.ok(samedi.x('2026-12-26', 1) > samedi.x('2026-12-26', 0))
}
// L'année sur chaque mois : à côté du nom, abrégé s'il le faut ; dès qu'un mois manque de place, sous tous les noms.
{
  const entete = (debut: string, fin: string, annees = true) => {
    const l = layout({ titre: '', periode: { debut, fin }, affichage: { annees }, projets: [] }, { measure, style: 'frise' })
    return l.scene.flatMap(p => (p.t === 'text' ? p.lines.map(s => s.text) : [])).filter(s => /[A-Z]|\d{4}/.test(s))
  }
  assert.deepEqual(entete('2026-09-01', '2026-12-31'), ['SEPTEMBRE 2026', 'OCTOBRE 2026', 'NOVEMBRE 2026', 'DÉCEMBRE 2026'])
  assert.deepEqual(entete('2026-09-01', '2026-12-31', false), ['SEPTEMBRE', 'OCTOBRE', 'NOVEMBRE', 'DÉCEMBRE'])
  assert.deepEqual(entete('2026-12-21', '2027-01-06'), ['DÉCEMBRE 2026', 'JANVIER 2027'])
  const an = entete('2026-07-01', '2027-06-30')
  assert.ok(an.length === 12 && an.every(s => / 202[67]$/.test(s)) && an.includes('SEPT. 2026'), an.join(' | '))
  const deuxAns = entete('2026-07-01', '2028-06-30')
  assert.deepEqual(['2026', '2027', '2028'].map(y => deuxAns.filter(s => s === y).length), [6, 12, 6], deuxAns.join(' | '))
  assert.ok(deuxAns.includes('JUIN') && deuxAns.includes('JUIL.') && !deuxAns.some(s => / 20/.test(s)), deuxAns.join(' | '))
  assert.deepEqual(entete('2026-07-01', '2030-06-30').filter(s => /^20/.test(s)), ['2026', '2027', '2028', '2029', '2030'])
}
// Dates masquées : un jalon sans titre n'a plus de libellé, donc plus de trait.
{
  const t = clone(EXEMPLE)
  delete t.projets[0]!.jalons[0]!.titre
  const traits = (dates: boolean) => layout({ ...t, affichage: { dates } }, { measure }).scene.filter(p => p.t === 'line' && p.width === 1.3).length
  assert.equal(traits(true) - traits(false), 1)
}
// L'exception d'un jalon l'emporte sur la règle de la timeline, dans les deux sens ; sa date reste au survol.
for (const dates of [true, false]) {
  const t: Timeline = { ...clone(EXEMPLE), affichage: { dates } }
  const ecrites = () => layout(t, { measure }).scene.flatMap(p => (p.t === 'text' && p.tip ? p.lines.filter(l => l.weight === 400) : [])).length
  const survol = () => layout(t, { measure }).scene.flatMap(p => (p.t === 'text' && p.tip ? [p.tip] : []))
  const [avant, tips] = [ecrites(), survol()]
  t.projets[0]!.jalons[0]!.afficherDate = !dates
  assert.equal(ecrites() - avant, dates ? -1 : 1)
  assert.deepEqual(survol(), tips)
}
// Le libellé d'un jalon placé à la main : chaque combinaison prend son côté et son ancre, sur le trait
// du jalon ; une clé retirée (undefined, comme le panneau) rend le placement d'origine.
{
  const libelle = (t: Timeline) => {
    const l = layout(t, { measure })
    const p = l.scene.find(q => q.t === 'text' && q.tip && sameRef(q.ref, { projet: 0, kind: 'jalon', index: 2 }))
    assert.ok(p?.t === 'text', 'libellé de « Connexion unifiée » absent')
    return { l, p }
  }
  const origine = libelle(EXEMPLE).p
  for (const cote of COTES) for (const alignement of ALIGNEMENTS) {
    const t = clone(EXEMPLE)
    Object.assign(t.projets[0]!.jalons[2]!, { cote, alignement })
    const { l, p } = libelle(t)
    const where = `libellé ${cote} ${alignement}`
    assert.equal(p.anchor, { gauche: 'end', centre: 'middle', droite: 'start' }[alignement], `${where} : ancre`)
    assert.equal(p.x, l.x(t.projets[0]!.jalons[2]!.date), `${where} : texte décalé de son trait`)
    const row = l.rows[0]!
    assert.ok(cote === 'haut' ? p.lines.at(-1)!.y + 3.5 <= row.bandTop : p.lines[0]!.y - 12.5 >= row.bandBottom, `${where} : côté`)
    assert.deepEqual(l.warnings, [], `${where} : avertissements`)
  }
  const t = clone(EXEMPLE)
  Object.assign(t.projets[0]!.jalons[2]!, { cote: undefined, alignement: undefined })
  assert.deepEqual(libelle(t).p, origine)
}
// Les phases en parallèle : celles qui se chevauchent s'empilent sous la première piste, un relais le
// jour même reste sur sa piste, les jalons gardent l'axe de la première piste.
for (const style of ['frise', 'gantt'] as const) {
  const l = layout(paralleles, { measure, style })
  const top = (index: number) => {
    const s = l.scene.find(q => (q.t === 'poly' || q.t === 'rect') && sameRef(q.ref, { projet: 0, kind: 'phase', index }))!
    return s.t === 'rect' ? s.y : s.t === 'poly' ? s.points[0]![1] : NaN
  }
  assert.ok(top(1) === top(0) && top(2) === top(0), `${style} : les phases qui se suivent restent sur la première piste`)
  assert.equal(top(3), top(0) + 36, `${style} : la phase en parallèle passe sur la piste suivante`)
  assert.equal(top(4), top(3), `${style} : le relais du même jour reste sur sa piste`)
  for (const p of l.scene) {
    if (p.t !== 'poly' || p.ref?.kind !== 'jalon' || p.ref.projet !== 0) continue
    const ys = p.points.map(q => q[1])
    assert.equal((Math.min(...ys) + Math.max(...ys)) / 2, top(0) + 13, `${style} : un jalon hors de la première piste`)
  }
  const sans = layout(EXEMPLE, { measure, style })
  const h = (r: { top: number, bottom: number }) => r.bottom - r.top
  assert.deepEqual(l.rows.map(h), sans.rows.map((r, i) => h(r) + (i ? 0 : 36)), `${style} : seule la ligne du projet grandit, d'une piste`)
}
// Un nom de phase trop long pour sa flèche passe hors de la bande, aligné sur le début de la phase :
// au-dessus pour la première piste, en dessous pour la dernière.
for (const style of STYLES) for (const width of [SLIDE_WIDTH, SLIDE_WIDTH * 2]) {
  const l = layout(nomsLongs, { measure, style, width })
  const row = l.rows[1]!
  for (const [index, side] of [[2, 'above'], [3, 'below']] as const) {
    const where = `noms-longs ${style} ${width} phase ${index}`
    const p = l.scene.find(q => q.t === 'text' && sameRef(q.ref, { projet: 1, kind: 'phase', index }))
    assert.ok(p?.t === 'text' && p.halo, `${where} : nom absent, ou dans la flèche`)
    assert.equal(p.x, l.x(nomsLongs.projets[1]!.phases[index]!.debut, 0), `${where} : nom décalé du début de la phase`)
    const [top, bottom] = [p.lines[0]!.y - 12.5, p.lines[0]!.y + 3.5]
    assert.ok(side === 'above' ? bottom <= row.bandTop : top >= row.bandBottom, `${where} : nom attendu ${side === 'above' ? 'au-dessus' : 'en dessous'} de la bande`)
  }
}
// Le nom d'une phase placé à la main (« En attente », sans losange dans sa flèche) : dehors, de chaque
// côté, sur le début, le milieu ou la fin de la phase ; dedans (côté absent), de gauche à droite dans
// la flèche ; décalé de quelques jours, à la place qu'il aurait sur la phase décalée d'autant, sans
// sortir de la flèche ; les clés retirées (undefined, comme le panneau) rendent le placement d'origine.
{
  const nom = (cote?: Cote, alignement?: Alignement, decalage?: number, phase: Partial<Phase> = {}) => {
    const t = clone(EXEMPLE)
    const f = Object.assign(t.projets[2]!.phases[1]!, { cote, alignement, decalage }, phase)
    const l = layout(t, { measure })
    const p = l.scene.find(q => q.t === 'text' && sameRef(q.ref, { projet: 2, kind: 'phase', index: 1 }))
    assert.ok(p?.t === 'text', 'nom de « En attente » absent')
    assert.deepEqual(l.warnings, [], `nom ${cote} ${alignement} : avertissements`)
    const [xs, xe] = [l.x(f.debut, 0), l.x(f.fin!, 1)]
    return { p, xs, xe, w: measure(f.nom, 700, p.lines[0]!.size), row: l.rows[2]! }
  }
  const near = (a: number, b: number, where: string) => assert.ok(Math.abs(a - b) < 1e-6, `${where} : x à ${a}, attendu ${b}`)
  for (const cote of COTES) for (const alignement of ALIGNEMENTS) {
    const { p, xs, xe, w, row } = nom(cote, alignement)
    const where = `nom ${cote} ${alignement}`
    assert.ok(p.halo, `${where} : resté dans la flèche`)
    near(p.x, { gauche: xs, centre: (xs + xe - w) / 2, droite: xe - w }[alignement], where)
    assert.ok(cote === 'haut' ? p.lines[0]!.y + 3.5 <= row.bandTop : p.lines[0]!.y - 12.5 >= row.bandBottom, `${where} : côté`)
  }
  const dedans = ALIGNEMENTS.map((alignement) => {
    const { p, xs, xe, w } = nom(undefined, alignement)
    assert.ok(!p.halo && p.x >= xs && p.x + w <= xe, `nom dans la flèche ${alignement} : sorti`)
    return p.x
  })
  assert.ok(dedans[0]! < dedans[1]! && dedans[1]! < dedans[2]!, `nom dans la flèche : ${dedans.join(', ')}`)
  {
    const { p, xs, xe, w } = nom('bas', 'centre', 5)
    const t = clone(EXEMPLE).projets[2]!.phases[1]!
    const l = layout(EXEMPLE, { measure })
    near(p.x, (l.x(fromDay(toDay(t.debut) + 5), 0) + l.x(fromDay(toDay(t.fin!) + 5), 1) - w) / 2, 'nom décalé de 5 jours')
    assert.ok(p.x > (xs + xe - w) / 2, 'nom décalé de 5 jours : vers la droite')
    const decale = nom(undefined, 'gauche', 5).p
    assert.ok(!decale.halo && decale.x > dedans[0]!, 'nom décalé dans la flèche : vers la droite')
    const bout = nom(undefined, 'gauche', 300)
    assert.ok(!bout.p.halo && bout.p.x + bout.w <= bout.xe, 'nom décalé au-delà de la flèche : ramené dedans')
  }
  // Placé à la main sur une ligne à deux pistes : contre sa flèche si la piste du dessous est libre à
  // cet endroit ; sinon (« Migration » et le losange de « Reprise » sous la fin), hors de la bande, mais
  // au premier couloir, avant les libellés de jalons.
  {
    const prolonge = { debut: '2026-11-10', fin: '2026-12-12' }
    const contre = nom('bas', 'gauche', undefined, prolonge)
    const top = contre.p.lines[0]!.y - 12.5, arrowBottom = contre.row.bandTop + 26
    assert.ok(contre.p.halo && top >= arrowBottom && top <= arrowBottom + 4, `nom en dessous à gauche : ${top - arrowBottom} px sous sa flèche`)
    const { p, row } = nom('bas', 'droite', undefined, prolonge)
    assert.ok(p.lines[0]!.y - 12.5 >= row.bandBottom && p.lines[0]!.y - 12.5 < row.bandBottom + 10, `nom en dessous à droite : au couloir ${p.lines[0]!.y - 12.5 - row.bandBottom} px sous la bande`)
  }
  assert.deepEqual(nom().p, layout(EXEMPLE, { measure }).scene.find(q => q.t === 'text' && sameRef(q.ref, { projet: 2, kind: 'phase', index: 1 })))
}
console.log('mise en page : ok')

// Le journal des nouveautés : versions uniques et datées, la plus récente en tête, égale à package.json.
{
  const versions = NOUVEAUTES.map(v => v.version)
  assert.equal(new Set(versions).size, versions.length, 'version en double')
  assert.equal(versions[0], pkg.version, 'la première entrée doit porter la version de package.json')
  for (const [i, v] of NOUVEAUTES.entries()) {
    assert.ok(isDate(v.date), `${v.version} : date invalide`)
    assert.ok(i === 0 || NOUVEAUTES[i - 1]!.date >= v.date, `${v.version} : les versions vont de la plus récente à la plus ancienne`)
    assert.ok(v.nouveau?.length || v.ameliore?.length || v.corrige?.length, `${v.version} : entrée vide`)
    if (v.video) for (const f of [v.video.src, v.video.poster]) assert.ok(existsSync(`public${f}`), `${v.version} : ${f} absent de public/`)
  }
  console.log('nouveautés : ok')
}

// Le lien : l'aller-retour rend exactement la timeline, un lien abîmé est refusé proprement.
{
  const grand = normalizeTimeline({ titre: 'Grand', projets: Array.from({ length: 6 }, () => clone(EXEMPLE.projets)).flat() })
  const vide = normalizeTimeline({ projets: [] })
  for (const t of [EXEMPLE, complet, grand, vide]) assert.deepEqual(await decodeTimeline(await encodeTimeline(t)), t)
  // Un lien d'avant les options (deux premiers projets de l'exemple) s'ouvre toujours à l'identique.
  const ancien = 'fZLNbhshFIVfBd31RBpm_MsuSruoFDdW3F3lBYFrlxYDASaKFfmB_Bx-sQoG2-Oo6g7pfNyfc88HeGDQ1M3krp7f1RQqiMDgGTfWRCSyI876yJUmQis0ESoIwGgFDlhDaQUa2M8P-AMMlumzSY_PPzaZSdIDl55vESqQwCYVILB2VoEARg9Vj3w5Hd9QW-dwhyaGHh3RzNJxneH6DD-jwBhLPTpuszo-rCv4nXtKYNMK9sDafq9HbkSuC6mCBNbeyA9Py2-PRCIRZc5CjeeZooWyxuC7soZ0Rm3U6Zj6v98IjnuStic7vlWvHRKMZLV6ImiiR-dVuJSeTYelvwbHBRJpRddvXyhaz4bYqlNvikgMROKOG4lXsJ1kcHS-Y7SdJ11UWgUesfOhzNorgZyOwqsY8qW5QU2c0jZexsue7oE1fb2FCkjQEF98P1Pz8b8o563sRFTWwGGd0ByTpsTk3jmtBE8y2dkXpfEmKgv-2qUeJQHtKCdg2p-4_W9appOSkmEOUnT2wOp-xPuIWqFPhxLJh_Mm02ZI_cAQs827yzCXg9DhQb7bqDZlmSszaofMwkokv6wPRKutuXo3u_Fu2b1cXAnR-tRyfVgf_gI'
  assert.deepEqual(await decodeTimeline(ancien), { ...clone(EXEMPLE), projets: EXEMPLE.projets.slice(0, 2) })
  const payload = await encodeTimeline(EXEMPLE)
  for (const bad of [payload.slice(0, -20), 'abc$', '']) {
    await assert.rejects(decodeTimeline(bad), TimelineError)
  }
  console.log(`lien : ok (exemple ${HASH_PREFIX.length + payload.length} caractères, ${grand.projets.length} projets ${(await encodeTimeline(grand)).length})`)

  // Le lien d'une IA : produit par la commande Node des instructions, il rend le fichier tel quel.
  const json = (t: Timeline) => deflateRawSync(Buffer.from(JSON.stringify(t, null, 2))).toString('base64url')
  for (const t of [EXEMPLE, complet, vide]) assert.deepEqual(await decodeTimeline(json(t), true), t)
  await assert.rejects(decodeTimeline(json(EXEMPLE).slice(0, -20), true), TimelineError)
  await assert.rejects(decodeTimeline(deflateRawSync(Buffer.from('{"titre": 1}')).toString('base64url'), true), /lien invalide : titre/)
  console.log(`lien d'une IA : ok (exemple ${JSON_PREFIX.length + json(EXEMPLE).length} caractères)`)
}

// Ce qu'une IA lit : l'exemple passe la validation, chaque valeur fermée est nommée, les
// commandes visent le site, le skill tient dans les limites de claude.ai et son ZIP se relit.
{
  const texte = instructions('https://exemple.fr')
  assert.deepEqual(normalizeTimeline(JSON.parse(/```json\n([\s\S]*?)\n```/.exec(texte)![1]!)), EXEMPLE_IA)
  for (const v of [...TYPES, ...COULEURS]) assert.ok(texte.includes(`"${v}"`), `${v} absent des instructions`)
  assert.equal(texte.match(/'https:\/\/exemple\.fr\/editeur#json='/g)?.length, 2)
  assert.ok(llmsTxt().startsWith('# Timeline\n\n> ') && llmsTxt().includes('\'ADRESSE_DU_SITE/editeur#json=\''))
  assert.ok(/\[[^[\]\r\n]+\]\([^)\r\n]+\)/.test(llmsTxt()), 'llms.txt : au moins un lien Markdown (contrôle Lighthouse)')
  assert.ok(SKILL_DESCRIPTION.length <= 200, 'description du skill : 200 caractères au plus')
  assert.ok(!/: | #/.test(SKILL_DESCRIPTION), 'description du skill : un texte YAML sans guillemets')
  const bytes = new Uint8Array(await skillZip('https://exemple.fr').arrayBuffer())
  const view = new DataView(bytes.buffer)
  const entries: Record<string, string> = {}
  for (let i = 0; view.getUint32(i, true) === 0x04034B50;) {
    const size = view.getUint32(i + 18, true)
    const n = view.getUint16(i + 26, true)
    const data = bytes.subarray(i + 30 + n, i + 30 + n + size)
    assert.equal(view.getUint32(i + 14, true), zlibCrc32(data))
    entries[new TextDecoder().decode(bytes.subarray(i + 30, i + 30 + n))] = new TextDecoder().decode(data)
    i += 30 + n + size
  }
  assert.deepEqual(Object.keys(entries), ['timeline/', 'timeline/SKILL.md'])
  assert.ok(entries['timeline/SKILL.md']!.startsWith(`---\nname: timeline\ndescription: ${SKILL_DESCRIPTION}\n---\n`))
  console.log(`ia : ok (instructions ${texte.length} caractères, skill ${bytes.length} octets)`)
}

// Le stockage du navigateur : l'ancien brouillon est repris tel quel, un index illisible
// se reconstruit, la plus récente vient en tête, une écriture refusée lève une erreur.
{
  const memory = (quota = Infinity) => {
    const m = new Map<string, string>()
    return {
      get length() { return m.size },
      key: (i: number) => [...m.keys()][i] ?? null,
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if ([...m.values()].join('').length + v.length - (m.get(k)?.length ?? 0) > quota) throw new DOMException('quota', 'QuotaExceededError')
        m.set(k, v)
      },
      removeItem: (k: string) => { m.delete(k) },
    }
  }
  const s = memory()
  assert.equal(migrate(s), null)
  s.setItem(DRAFT_KEY, '{"titre":"Brouillon", "projets": [')
  const ancien = migrate(s)!
  assert.equal(s.getItem(DRAFT_KEY), null)
  assert.equal(load(s, ancien), '{"titre":"Brouillon", "projets": [')
  const a = create(s, { ...clone(EXEMPLE), titre: 'A' }, 2)
  const b = create(s, { ...clone(EXEMPLE), titre: 'B' }, 1)
  assert.deepEqual(list(s).map(e => e.titre), ['Sans titre', 'A', 'B'])
  save(s, b, { ...clone(EXEMPLE), titre: 'B modifiée' }, Date.now() + 1)
  assert.deepEqual(list(s).map(e => e.titre), ['B modifiée', 'Sans titre', 'A'])
  s.setItem('timeline:index', '{oups')
  assert.deepEqual(list(s).map(e => e.id).sort(), [a, b, ancien].sort())
  remove(s, a)
  assert.deepEqual(list(s).map(e => e.id).sort(), [b, ancien].sort())
  assert.throws(() => create(memory(100), clone(EXEMPLE)), /quota/)
  console.log('stockage : ok')
}

// La session à plusieurs, sans réseau : chaque participant a sa timeline, son document Yjs
// et son pont ; les mises à jour passent de l'un à l'autre comme par le relais.
{
  const peer = (t: Timeline = { titre: '', projets: [] }) => {
    const ydoc = new Y.Doc()
    return { ydoc, bridge: createBridge(ydoc), doc: clone(t) }
  }
  type Peer = ReturnType<typeof peer>
  const send = (from: Peer, to: Peer) => Y.applyUpdate(to.ydoc, Y.encodeStateAsUpdate(from.ydoc, Y.encodeStateVector(to.ydoc)))
  /** A ouvre la session avec l'exemple, B la rejoint. */
  const start = () => {
    const a = peer(EXEMPLE)
    a.bridge.push(a.doc)
    a.bridge.undo.clear()
    const b = peer()
    send(a, b)
    assert.ok(b.bridge.pull(b.doc))
    return [a, b] as const
  }
  /** Chacun envoie ses modifications, reçoit celles de l'autre et les affiche. */
  const exchange = (a: Peer, b: Peer) => {
    a.bridge.push(a.doc)
    b.bridge.push(b.doc)
    send(a, b)
    send(b, a)
    assert.ok(a.bridge.pull(a.doc) && b.bridge.pull(b.doc))
    assert.deepEqual(a.doc, b.doc)
  }
  {
    const [a, b] = start()
    assert.deepEqual(b.doc, EXEMPLE)
    // Deux éléments modifiés en même temps.
    a.doc.projets[0]!.nom = 'Portail A'
    b.doc.projets[1]!.phases[0]!.nom = 'Phase B'
    exchange(a, b)
    assert.equal(b.doc.projets[0]!.nom, 'Portail A')
    assert.equal(a.doc.projets[1]!.phases[0]!.nom, 'Phase B')
    // Un ajout de chaque côté : les deux restent.
    const n = a.doc.projets[0]!.jalons.length
    a.doc.projets[0]!.jalons.push({ date: '2026-10-01', type: 'atelier', titre: 'de A' })
    b.doc.projets[0]!.jalons.push({ date: '2026-10-02', type: 'livraison', titre: 'de B' })
    exchange(a, b)
    assert.deepEqual(a.doc.projets[0]!.jalons.slice(n).map(j => j.titre).sort(), ['de A', 'de B'])
    // Suppression contre modification : la suppression l'emporte.
    a.doc.projets.splice(2, 1)
    b.doc.projets[2]!.nom = 'Renommé'
    exchange(a, b)
    assert.equal(a.doc.projets.length, EXEMPLE.projets.length - 1)
    assert.ok(!b.doc.projets.some(p => p.nom === 'Renommé'))
    // Un projet déplacé pendant qu'un autre en renomme un troisième.
    const [p0, p1] = [a.doc.projets[0]!.nom, a.doc.projets[1]!.nom]
    a.doc.projets.splice(1, 0, a.doc.projets.splice(0, 1)[0]!)
    b.doc.projets[2]!.nom = 'Dernier'
    exchange(a, b)
    assert.deepEqual(b.doc.projets.map(p => p.nom), [p1, p0, 'Dernier'])
    // L'exception d'un jalon, le côté de son libellé et l'alignement d'un nom de phase passent à l'autre, et leur retrait aussi.
    Object.assign(a.doc.projets[0]!.jalons[0]!, { afficherDate: false, cote: 'haut' })
    a.doc.projets[0]!.phases[0]!.alignement = 'centre'
    exchange(a, b)
    assert.equal(b.doc.projets[0]!.jalons[0]!.afficherDate, false)
    assert.equal(b.doc.projets[0]!.jalons[0]!.cote, 'haut')
    assert.equal(b.doc.projets[0]!.phases[0]!.alignement, 'centre')
    Object.assign(b.doc.projets[0]!.jalons[0]!, { afficherDate: undefined, cote: undefined })
    b.doc.projets[0]!.phases[0]!.alignement = undefined
    exchange(a, b)
    assert.ok(!('afficherDate' in a.doc.projets[0]!.jalons[0]!) && !('cote' in a.doc.projets[0]!.jalons[0]!))
    assert.ok(!('alignement' in a.doc.projets[0]!.phases[0]!))
    // Rien de changé, rien d'envoyé.
    let updates = 0
    a.ydoc.on('update', () => updates++)
    a.bridge.push(a.doc)
    assert.equal(updates, 0)
    // La timeline remplacée en entier (panneau JSON) : rien ne reste de l'ancienne.
    a.doc = clone(EXEMPLES[1]!.timeline)
    exchange(a, b)
    assert.deepEqual(b.doc, EXEMPLES[1]!.timeline)
  }
  {
    // Un glisser : les modifications reçues attendent sa fin, et il ne les défait pas.
    const [a, b] = start()
    const titres = EXEMPLE.projets[0]!.jalons.map(j => j.titre)
    b.doc.projets[0]!.jalons.splice(0, 1)
    b.doc.projets[0]!.jalons[0]!.titre = 'Modifié par B'
    b.doc.projets[0]!.jalons.push({ date: '2026-10-02', type: 'livraison', titre: 'Ajouté par B' })
    b.bridge.push(b.doc)
    send(b, a) // reçu, pas encore affiché : A désigne toujours le jalon par son ancien indice
    a.doc.projets[0]!.jalons[2]!.date = '2026-09-15'
    a.bridge.push(a.doc)
    a.doc.projets[0]!.jalons[2]!.date = '2026-09-16'
    a.bridge.push(a.doc)
    assert.ok(a.bridge.pull(a.doc))
    const jalons = a.doc.projets[0]!.jalons
    assert.deepEqual(jalons.map(j => j.titre), ['Modifié par B', ...titres.slice(2), 'Ajouté par B'])
    assert.equal(jalons[1]!.date, '2026-09-16')
    send(a, b)
    assert.ok(b.bridge.pull(b.doc))
    assert.deepEqual(a.doc, b.doc)
  }
  {
    // Annuler ne défait que ses propres modifications.
    const [a, b] = start()
    a.doc.titre = 'Titre de A'
    a.bridge.push(a.doc)
    a.bridge.undo.stopCapturing()
    b.doc.projets[0]!.nom = 'Nom de B'
    exchange(a, b)
    a.bridge.undo.undo()
    assert.ok(a.bridge.pull(a.doc))
    assert.equal(a.doc.titre, EXEMPLE.titre)
    assert.equal(a.doc.projets[0]!.nom, 'Nom de B')
    a.bridge.undo.redo()
    assert.ok(a.bridge.pull(a.doc))
    assert.equal(a.doc.titre, 'Titre de A')
    send(a, b)
    assert.ok(b.bridge.pull(b.doc))
    assert.deepEqual(a.doc, b.doc)
  }
  {
    // La saisie en cours passe telle quelle : espace final, texte vide.
    const [a, b] = start()
    a.doc.projets[0]!.nom = 'Portail '
    a.doc.titre = ''
    a.bridge.push(a.doc)
    send(a, b)
    assert.ok(b.bridge.pull(b.doc))
    assert.equal(b.doc.projets[0]!.nom, 'Portail ')
    assert.equal(b.doc.titre, '')
  }
  // Un document rendu invalide par un participant n'est pas affiché.
  const list = (y: Y.Map<unknown>, k: string) => y.get(k) as Y.Array<Y.Map<unknown>>
  const corruptions: ((root: Y.Map<unknown>) => void)[] = [
    root => root.set('inconnu', 1),
    root => list(list(root, 'projets').get(0), 'jalons').get(0).set('date', 'demain'),
    root => root.set('projets', [1, 2]),
  ]
  for (const corrupt of corruptions) {
    const [a, b] = start()
    corrupt(a.ydoc.getMap('timeline'))
    send(a, b)
    assert.equal(read(b.ydoc), null)
    assert.equal(b.bridge.pull(b.doc), false)
    assert.deepEqual(b.doc, EXEMPLE)
  }
  console.log('session : ok')
}

// Le protocole chiffré, au-dessus d'un relais en mémoire qui suit les règles de relay/server.ts.
// `net.tamper` modifie ou retient un message au passage, `net.kicks = false` ignore les exclusions :
// un relais malveillant.
{
  const net = (() => {
    const rooms = new Map<string, { token: string, owner: string | null, members: Set<string> }>()
    const conns = new Map<string, { onMessage: (m: any) => void, room?: string }>()
    const state = { tamper: null as null | ((to: string, m: any) => any), kicks: true, sent: [] as { to: string, m: any }[] }
    let next = 0
    const deliver = (to: string, m: any) => {
      const c = conns.get(to)
      const out = state.tamper ? state.tamper(to, m) : m
      state.sent.push({ to, m })
      if (c && out) queueMicrotask(() => c.onMessage(out))
    }
    function handle(id: string, m: any) {
      const c = conns.get(id)
      if (!c) return
      if (m.t === 'open') {
        let r = rooms.get(m.room)
        if (!r) rooms.set(m.room, r = { token: m.token, owner: null, members: new Set() })
        else if (r.token !== m.token) return
        const peers = [...r.members]
        r.owner = id
        r.members.add(id)
        c.room = m.room
        deliver(id, { t: 'ready', id, owner: id, peers })
        for (const p of peers) deliver(p, { t: 'owner', id })
        return
      }
      if (m.t === 'join') {
        const r = rooms.get(m.room)
        if (!r) return deliver(id, { t: 'closed', reason: 'absent' })
        r.members.add(id)
        c.room = m.room
        deliver(id, { t: 'ready', id, owner: r.owner })
        if (r.owner) deliver(r.owner, { t: 'peer', id })
        return
      }
      const r = c.room ? rooms.get(c.room) : undefined
      if (!r) return
      if (m.t === 'send') for (const o of m.to ? [m.to] : r.members) { if (o !== id && r.members.has(o)) deliver(o, { t: 'msg', from: id, d: m.d }) }
      else if (m.t === 'kick' && r.owner === id && state.kicks) {
        deliver(m.id, { t: 'closed', reason: 'kicked' })
        r.members.delete(m.id)
      }
      else if (m.t === 'close' && r.owner === id) for (const o of r.members) deliver(o, { t: 'closed', reason: 'ended' })
    }
    function leave(id: string) {
      const room = conns.get(id)?.room
      const r = room ? rooms.get(room) : undefined
      conns.delete(id)
      if (!r) return
      r.members.delete(id)
      if (r.owner === id) {
        r.owner = null
        for (const o of r.members) deliver(o, { t: 'gone', id })
      }
      else if (r.owner) deliver(r.owner, { t: 'gone', id })
    }
    return Object.assign(state, {
      connect(onMessage: (m: any) => void) {
        const id = `c${next++}`
        conns.set(id, { onMessage })
        return { id, send: (m: any) => queueMicrotask(() => handle(id, m)), close: () => leave(id), inject: (m: any) => queueMicrotask(() => onMessage(m)) }
      },
    })
  })()
  const settle = async () => { for (let i = 0; i < 40; i++) await new Promise(r => setTimeout(r, 2)) }
  const ownerOf = async (ydoc: Y.Doc, saved?: Awaited<ReturnType<Owner['save']>>) => {
    const s = { people: [] as Person[], arrivals: [] as string[], cursors: [] as any[], closed: '' }
    let o!: Owner
    const c = net.connect(m => o.receive(m))
    o = await createOwner({ ydoc, name: 'Alice', relay: c.send, batch: 0, saved, events: {
      roster: (p) => { s.people = p },
      arrival: p => s.arrivals.push(p.name),
      cursor: (_, d) => s.cursors.push(d),
      closed: (r) => { s.closed = r },
    } })
    c.send({ t: 'open', room: o.room, token: o.token })
    return { o, c, s, ydoc }
  }
  const guestOf = async (fragment: string, name: string) => {
    const s = { ydoc: null as Y.Doc | null, right: '', people: [] as Person[], refused: false, closed: '', resets: 0, away: false, cursors: [] as any[] }
    const link = parseLink(fragment)!
    let g!: GuestSession
    const c = net.connect(m => g.receive(m))
    g = await createGuest({ link, name, relay: c.send, batch: 0, events: {
      joined: (r, d) => Object.assign(s, { right: r, ydoc: d }),
      reset: (d) => { s.ydoc = d; s.resets++ },
      roster: (p) => { s.people = p },
      refused: () => { s.refused = true },
      away: () => { s.away = true },
      back: () => { s.away = false },
      cursor: (_, d) => s.cursors.push(d),
      closed: (r) => { s.closed = r },
    } })
    c.send({ t: 'join', room: link.room })
    return { g, c, s }
  }
  const titre = (d: Y.Doc | null) => read(d!)?.titre
  const setTitre = (d: Y.Doc | null, v: string) => d!.getMap('timeline').set('titre', v)

  const ydoc = new Y.Doc()
  createBridge(ydoc).push(clone(EXEMPLE))
  const A = await ownerOf(ydoc)
  await settle()
  assert.deepEqual(parseLink(A.o.link('edit')), { room: A.o.room, secret: parseLink(A.o.link('edit'))!.secret, fp: parseLink(A.o.link('read'))!.fp })
  assert.notEqual(A.o.link('edit'), A.o.link('read'))
  assert.equal(parseLink('#s1=abc.def.ghi'), null)

  // Arrivées : chacun reçoit la timeline et la liste des participants.
  const B = await guestOf(A.o.link('edit'), 'Bob')
  await settle()
  const C = await guestOf(A.o.link('read'), '  Carole  ')
  await settle()
  assert.equal(B.s.right, 'edit')
  assert.equal(C.s.right, 'read')
  assert.deepEqual(read(C.s.ydoc!), read(A.ydoc))
  assert.deepEqual(A.s.arrivals, ['Bob', 'Carole'])
  assert.deepEqual(B.s.people.map(p => `${p.name}:${p.right}`), ['Alice:owner', 'Bob:edit', 'Carole:read'])

  // Une modification de Bob passe par Alice, qui la rediffuse.
  setTitre(B.s.ydoc, 'Par Bob')
  await settle()
  assert.equal(titre(A.ydoc), 'Par Bob')
  assert.equal(titre(C.s.ydoc), 'Par Bob')
  // Carole, en lecture seule, n'envoie rien.
  setTitre(C.s.ydoc, 'Par Carole')
  await settle()
  assert.equal(titre(A.ydoc), 'Par Bob')

  // Ève a le lien en lecture seule et un client modifié qui envoie quand même une modification : refusée.
  {
    const link = parseLink(A.o.link('read'))!
    const dh = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits'])
    const pub = new Uint8Array(await crypto.subtle.exportKey('raw', dh.publicKey))
    const hmac = await crypto.subtle.importKey('raw', fromBase64url(link.secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
    let key: CryptoKey
    const e = net.connect(async (m) => {
      if (m.t !== 'msg') return
      const d = JSON.parse(m.d)
      const reply = (v: object) => e.send({ t: 'send', to: m.from, d: JSON.stringify(v) })
      if (d.k === 'offer') {
        key = await pairKey(dh.privateKey, fromBase64url(d.dh), link.room)
        reply({ k: 'hello', dh: toBase64url(pub), proof: toBase64url(new Uint8Array(await crypto.subtle.sign('HMAC', hmac, pub))), box: await seal(key, { name: 'Ève' }, `${link.room}/hello`) })
      }
      if (d.k === 'welcome') {
        const forged = new Y.Doc()
        Y.applyUpdate(forged, Y.encodeStateAsUpdate(A.ydoc))
        const sv = Y.encodeStateVector(forged)
        setTitre(forged, 'Par Ève')
        reply({ k: 'edit', box: await seal(key, { u: toBase64url(Y.encodeStateAsUpdate(forged, sv)) }, `${link.room}/edit`) })
      }
    })
    e.send({ t: 'join', room: link.room })
    await settle()
    assert.ok(A.s.arrivals.includes('Ève'))
    assert.equal(titre(A.ydoc), 'Par Bob')
    A.o.exclude(e.id)
    await settle()
  }

  // Une modification qui rend la timeline invalide n'est pas appliquée : Bob reprend l'état d'Alice.
  B.s.ydoc!.getMap('timeline').set('inconnu', 1)
  await settle()
  assert.equal(B.s.resets, 1)
  assert.deepEqual(read(B.s.ydoc!), read(A.ydoc))
  assert.ok(read(A.ydoc))
  // Ce message rejoué par le relais ne remet pas Bob en arrière.
  const state = net.sent.findLast(x => x.to === B.c.id && x.m.t === 'msg' && JSON.parse(x.m.d).k === 'state')!.m
  setTitre(B.s.ydoc, 'Après')
  await settle()
  B.c.inject(state)
  await settle()
  assert.equal(B.s.resets, 1)
  assert.equal(titre(B.s.ydoc), 'Après')

  // Le `hello` de Bob rejoué depuis une autre connexion ne fait pas entrer un second Bob.
  {
    const hello = net.sent.find(x => x.to === A.c.id && x.m.t === 'msg' && x.m.from === B.c.id && JSON.parse(x.m.d).k === 'hello')!.m
    const x = net.connect(() => {})
    x.send({ t: 'join', room: A.o.room })
    await settle()
    A.c.inject({ ...hello, from: x.id })
    await settle()
    assert.equal(A.o.people().filter(p => p.name === 'Bob').length, 1)
    x.close()
  }

  // Curseurs : à tous, chiffrés avec la clé de session.
  await B.g.cursor({ x: 10, y: 20 })
  await settle()
  assert.deepEqual(A.s.cursors.at(-1), { x: 10, y: 20 })
  assert.deepEqual(C.s.cursors.at(-1), { x: 10, y: 20 })

  // Exclue, Carole ne lit plus rien, même si le relais la garde connectée. (Son titre
  // écrit en lecture seule reste chez elle et masque celui des autres : on suit le sous-titre.)
  const sous = (d: Y.Doc | null) => read(d!)?.sousTitre
  const setSous = (d: Y.Doc, v: string) => d.getMap('timeline').set('sousTitre', v)
  setSous(A.ydoc, 'Avant exclusion')
  await settle()
  assert.equal(sous(C.s.ydoc), 'Avant exclusion')
  net.kicks = false
  await A.o.exclude(C.c.id)
  setSous(A.ydoc, 'Après exclusion')
  await settle()
  net.kicks = true
  assert.equal(sous(B.s.ydoc), 'Après exclusion')
  assert.equal(sous(C.s.ydoc), 'Avant exclusion')
  assert.deepEqual(B.s.people.map(p => p.name), ['Alice', 'Bob'])

  // Un message altéré en route est ignoré.
  const D = await guestOf(A.o.link('read'), 'Denis')
  await settle()
  assert.equal(sous(D.s.ydoc), 'Après exclusion')
  net.tamper = (to, m) => {
    if (to !== D.c.id || m.t !== 'msg' || JSON.parse(m.d).k !== 'up') return m
    const d = JSON.parse(m.d)
    return { ...m, d: JSON.stringify({ ...d, box: d.box.slice(0, 20) + (d.box[20] === 'A' ? 'B' : 'A') + d.box.slice(21) }) }
  }
  setSous(A.ydoc, 'Altéré pour Denis')
  await settle()
  net.tamper = null
  assert.equal(sous(B.s.ydoc), 'Altéré pour Denis')
  assert.equal(sous(D.s.ydoc), 'Après exclusion')

  // Un lien au mauvais secret est refusé ; une fausse empreinte n'aboutit à rien.
  const lien = parseLink(A.o.link('edit'))!
  const faux = await guestOf(`#s1=${lien.room}.${toBase64url(new Uint8Array(16))}.${lien.fp}`, 'Intrus')
  const usurpe = await guestOf(`#s1=${lien.room}.${lien.secret}.${toBase64url(new Uint8Array(32))}`, 'Dupe')
  await settle()
  assert.ok(faux.s.refused)
  assert.equal(faux.s.right, '')
  assert.equal(usurpe.s.right, '')
  // Un nouveau lien : l'ancien ne fait plus entrer.
  const ancien = A.o.link('edit')
  A.o.renew('edit')
  const tard = await guestOf(ancien, 'Tard')
  await settle()
  assert.ok(tard.s.refused)

  // Alice recharge la page : elle reprend la session, Bob reprend son état et continue.
  const saved = await A.o.save()
  A.c.close()
  await settle()
  assert.ok(B.s.away)
  const ydoc2 = new Y.Doc()
  createBridge(ydoc2).push(read(A.ydoc)!)
  const A2 = await ownerOf(ydoc2, saved)
  await settle()
  assert.ok(!B.s.away)
  assert.equal(B.s.resets, 2)
  setTitre(B.s.ydoc, 'Après rechargement')
  await settle()
  assert.equal(titre(A2.ydoc), 'Après rechargement')

  // Arrêter : tout le monde est déconnecté.
  A2.o.stop()
  await settle()
  assert.equal(B.s.closed, 'ended')
  console.log('session chiffrée : ok')
}
