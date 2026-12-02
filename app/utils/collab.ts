/**
 * Le pont entre la timeline de l'éditeur et le document Yjs d'une session à
 * plusieurs. Les composants modifient la timeline sur place en désignant les
 * éléments par leur indice ; `push` traduit ces modifications en opérations Yjs,
 * `pull` reporte sur la timeline l'état du document.
 *
 * Forme du document : une Y.Map `timeline`. `projets`, et dans chaque projet
 * `phases` et `jalons`, sont des Y.Array de Y.Map ; les autres champs sont des
 * valeurs simples : à deux sur le même champ, la dernière écriture l'emporte.
 *
 * Chaque élément de la timeline est relié à sa Y.Map par identité, et chaque
 * Y.Map garde ce que la timeline affichait au dernier échange. `push` ne
 * transmet donc que ce qui a changé ici : il ne défait jamais une modification
 * reçue que la timeline n'affiche pas encore (elle attend la fin d'un glisser).
 *
 * Sans Vue : `raw` rend l'objet sous un proxy réactif (`toRaw`), pour que
 * l'identité tienne par tous les chemins d'accès.
 */
import * as Y from 'yjs'
import { normalizeTimeline, type Timeline } from './timeline.ts'

/** L'origine des modifications faites ici : Annuler ne défait qu'elles. */
export const LOCAL = Symbol('local')

type Obj = Record<string, any>
type YMap = Y.Map<unknown>
// Les listes d'éléments : celles de la racine, puis celles de chaque élément d'une liste.
const ROOT = ['projets']
const LISTS: Record<string, string[]> = { projets: ['phases', 'jalons'], phases: [], jalons: [] }

const shaped = (y: YMap, lists: string[]): boolean => lists.every((k) => {
  const a = y.get(k)
  return a === undefined || (a instanceof Y.Array && a.toArray().every(i => i instanceof Y.Map && shaped(i, LISTS[k]!)))
})

/** La timeline du document, validée ; null si un participant l'a rendue invalide. */
export function read(ydoc: Y.Doc): Timeline | null {
  const root = ydoc.getMap('timeline')
  if (!shaped(root, ROOT)) return null
  try { return normalizeTimeline(root.toJSON(), { live: true }) }
  catch { return null }
}

export type Bridge = ReturnType<typeof createBridge>

export function createBridge(ydoc: Y.Doc, raw: <T>(o: T) => T = o => o) {
  const root = ydoc.getMap('timeline')
  const yOf = new WeakMap<object, YMap>()
  const objOf = new WeakMap<YMap, object>()
  const link = (o: object, y: YMap) => {
    yOf.set(o, y)
    objOf.set(y, o)
  }
  // Par Y.Map, ce que la timeline affichait au dernier échange : les champs en JSON, les listes en identités.
  const fieldsOf = new WeakMap<YMap, Record<string, string>>()
  const itemsOf = new WeakMap<YMap, Record<string, object[]>>()
  const fields = (o: Obj, lists: string[]) =>
    Object.fromEntries(Object.entries(o).filter(([k, v]) => v !== undefined && !lists.includes(k)).map(([k, v]) => [k, JSON.stringify(v)]))

  function pushMap(o: Obj, y: YMap, lists: string[]) {
    const before = fieldsOf.get(y) ?? {}
    const now = fields(o, lists)
    for (const k of new Set([...Object.keys(before), ...Object.keys(now)])) {
      if (before[k] === now[k]) continue
      if (now[k] === undefined) y.delete(k)
      else y.set(k, JSON.parse(now[k]))
    }
    fieldsOf.set(y, now)
    const memo: Record<string, object[]> = {}
    for (const k of lists) memo[k] = pushList(o, k, y, LISTS[k]!)
    itemsOf.set(y, memo)
  }

  function pushList(o: Obj, key: string, y: YMap, lists: string[]) {
    let ya = y.get(key) as Y.Array<YMap> | undefined
    if (!(ya instanceof Y.Array)) y.set(key, ya = new Y.Array<YMap>())
    const items: Obj[] = o[key] ?? []
    const before = itemsOf.get(y)?.[key] ?? []
    const at = (it: object) => {
      const yi = yOf.get(it)
      return yi ? ya.toArray().indexOf(yi) : -1
    }
    // Supprimés ici.
    for (const it of before) {
      const i = items.includes(it) ? -1 : at(it)
      if (i >= 0) ya.delete(i, 1)
    }
    // Ajoutés ou déplacés ici : placés juste après l'élément qui les précède. Ce qu'un autre a
    // ajouté reste où il est.
    let last = -1
    for (const it of items) {
      const known = before.includes(it)
      let i = known ? at(it) : -1
      if (known && i < 0) continue // supprimé par un autre : la réception le retirera d'ici
      if (i >= 0 && i <= last) {
        // ponytail: un déplacement recrée l'élément ; une modification simultanée de cet élément par un autre se perd.
        ya.delete(i, 1)
        last--
        i = -1
      }
      if (i < 0) {
        i = last + 1
        const yi = new Y.Map<unknown>()
        ya.insert(i, [yi])
        link(it, yi)
      }
      pushMap(it, ya.get(i), lists)
      last = i
    }
    return [...items]
  }

  function pullMap(o: Obj, y: YMap, json: Obj, lists: string[]) {
    for (const k of Object.keys(o)) if (!(k in json)) delete o[k]
    for (const [k, v] of Object.entries(json)) {
      if (!lists.includes(k) && JSON.stringify(o[k]) !== JSON.stringify(v)) o[k] = v
    }
    fieldsOf.set(y, fields(json, lists))
    const memo: Record<string, object[]> = {}
    for (const k of lists) memo[k] = pullList(o, k, y.get(k) as Y.Array<YMap> | undefined, json[k], LISTS[k]!)
    itemsOf.set(y, memo)
  }

  function pullList(o: Obj, key: string, ya: Y.Array<YMap> | undefined, items: Obj[], lists: string[]) {
    const current: Obj[] = o[key] ??= []
    const next = (ya?.toArray() ?? []).map((yi, i) => {
      const known = objOf.get(yi)
      let it = known && current.find(c => raw(c) === known)
      if (!it) link(it = {}, yi)
      pullMap(it, yi, items[i]!, lists)
      return it
    })
    if (next.length !== current.length || next.some((n, i) => raw(n) !== raw(current[i]))) current.splice(0, current.length, ...next)
    return next.map(raw)
  }

  // Une saisie ou un geste est une seule étape : seul `stopCapturing` les sépare, comme `snapshot`.
  const undo = new Y.UndoManager(root, { trackedOrigins: new Set([LOCAL]), captureTimeout: Infinity })
  const listeners: ((update: Uint8Array, origin: unknown) => void)[] = []

  return {
    ydoc,
    undo,
    /** Le document n'a encore rien reçu. */
    empty: () => root.size === 0,
    /** Envoie dans le document ce qui a changé ici depuis le dernier échange. `t` : la timeline hors proxy. */
    push: (t: Timeline) => ydoc.transact(() => pushMap(t as Obj, root, ROOT), LOCAL),
    /** Reporte le document sur la timeline, sur place. Faux, sans rien toucher, si le document est invalide. */
    pull(t: Timeline) {
      const json = read(ydoc)
      if (!json) return false
      pullMap(t as Obj, root, json, ROOT)
      return true
    },
    /** `fn` à chaque modification venue d'ailleurs : un autre participant, ou Annuler. */
    onChange(fn: () => void) {
      const listener = (_: Uint8Array, origin: unknown) => {
        if (origin !== LOCAL) fn()
      }
      listeners.push(listener)
      ydoc.on('update', listener)
    },
    destroy() {
      undo.destroy()
      for (const l of listeners) ydoc.off('update', l)
    },
  }
}
