/**
 * Contrôles du modèle, du lien, de la mise en page et du stockage, sans navigateur :
 *
 *   node scripts/check.ts
 *
 * Sort en erreur au premier contrôle qui rate.
 */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { layout, SLIDE_WIDTH } from '../app/utils/layout.ts'
import { deflateRawSync, crc32 as zlibCrc32 } from 'node:zlib'
import { EXEMPLE_IA, instructions, llmsTxt, SKILL_DESCRIPTION, skillZip } from '../app/utils/ia.ts'
import { decodeTimeline, encodeTimeline, HASH_PREFIX, JSON_PREFIX } from '../app/utils/share.ts'
import { contrast } from '../app/utils/styles.ts'
import { create, DRAFT_KEY, list, load, migrate, remove, save } from '../app/utils/store.ts'
import { sameRef } from '../app/utils/svg.ts'
import { EXEMPLE, EXEMPLES } from '../app/utils/exemples.ts'
import { NOUVEAUTES } from '../app/utils/nouveautes.ts'
import pkg from '../package.json' with { type: 'json' }
import { bounds, COULEURS, fromDay, isDate, normalizeTimeline, STYLES, type Timeline, TimelineError, toDay, TYPES } from '../app/utils/timeline.ts'

const clone = <T>(v: T): T => structuredClone(v)
const TODAY = '2026-11-25'
// Toutes les options à la fois : fond sombre, titre dans l'image, dates masquées, repère du jour.
const complet: Timeline = { ...clone(EXEMPLE), sousTitre: 'Comité du 25/11', fond: '#1f2d5c', affichage: { aujourdhui: true, titre: true, dates: false, weekends: false }, libelles: { gouvernance: 'COPIL', sprint_review: 'Sprint review' }, marques: { atelier: { forme: 'triangle' }, gouvernance: { couleur: 'bleu', forme: 'etoile' }, livraison: { forme: 'carre' }, retour: { couleur: 'violet' } } }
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
  rejects(t, 'projets[2] (Migration des données) > jalons[1] > titel : champ inconnu (attendus : date, type, titre, detail)')
  rejects({ projets: [{ nom: 'A', phases: [{ nom: 'X', debut: '2026-01-01', couleur: 'rouge' }] }] },
    'projets[0] (A) > phases[0] > couleur : valeur inconnue (attendues : bleu, orange, vert, violet, gris, vert_clair)')
}
assert.deepEqual(normalizeTimeline(clone(complet)), complet)
rejects({ fond: 'bleu', projets: [] }, 'fond : couleur attendue (#rrggbb)')
rejects({ affichage: { legend: false }, projets: [] }, 'affichage > legend : champ inconnu (attendus : aujourdhui, legende, titre, dates, weekends)')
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
const cas: [string, Timeline][] = [...EXEMPLES.map((e): [string, Timeline] => [e.slug, e.timeline]), ['complet', complet], ['conges-sombre', congesSombre], ['paralleles', paralleles]]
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
    // Une boîte par libellé de jalon, dans l'ordre de leurs traits.
    const labels = l.scene.flatMap((p) => {
      if (p.t !== 'text' || !p.tip) return []
      const w = Math.max(...p.lines.map(line => measure(line.text, line.weight, line.size)))
      const left = p.anchor === 'middle' ? p.x - w / 2 : p.anchor === 'start' ? p.x : p.x - w
      return [{ left, right: left + w, top: p.lines[0]!.y - 12.5, bottom: p.lines.at(-1)!.y + 3.5 }]
    })
    const stems = l.scene.filter(p => p.t === 'line' && p.width === 1.3) as { x1: number, y1: number, y2: number }[]
    assert.equal(labels.length, stems.length, `${where} : un trait par libellé`)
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
// Dates masquées : un jalon sans titre n'a plus de libellé, donc plus de trait.
{
  const t = clone(EXEMPLE)
  delete t.projets[0]!.jalons[0]!.titre
  const traits = (dates: boolean) => layout({ ...t, affichage: { dates } }, { measure }).scene.filter(p => p.t === 'line' && p.width === 1.3).length
  assert.equal(traits(true) - traits(false), 1)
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
