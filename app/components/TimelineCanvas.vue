<script setup lang="ts">
import { Plus } from '@lucide/vue'
import { ZOOM } from '~/composables/useTimeline'
import { layout, type Layout, type ItemRef as Sel } from '~/utils/layout'
import { sameRef, svgInner } from '~/utils/svg'
import type { MenuTarget } from '~/components/ContextMenu.vue'
import { track } from '~/utils/track'
import { type Alignement, ALIGNEMENT_LABELS, ALIGNEMENTS, type Cote, COTE_LABELS, COTES, ddmmyyyy, fromDay, type Timeline, toDay } from '~/utils/timeline'

/*
 * La timeline est une page posée sur un fond, à sa taille d'export (1 600 px) :
 * ce qu'on modifie est ce qu'on exporte. Le zoom l'agrandit en entier, texte
 * compris ; molette, deux doigts, glisser le fond ou Espace + glisser la déplacent.
 * Sur la page : clic pour sélectionner, glisser le symbole d'un jalon, la flèche d'une
 * phase ou ses bords pour changer ses dates, le texte d'un jalon ou le nom d'une phase
 * pour le placer (six places aimantées ; une phase y ajoute sa flèche et le jour près), glisser
 * sur une ligne vide pour dessiner une phase, double-clic sur un
 * élément pour le renommer, ailleurs sur une ligne pour poser un jalon. Sous le
 * dernier projet, une ligne « Ajouter un projet » qui n'existe que dans l'éditeur.
 */
// Les marges que laissent le rail, le panneau et la pastille qui flottent au-dessus :
// la zone libre, où la page s'ajuste et se centre.
const props = defineProps<{ inset: { top: number, right: number, bottom: number, left: number } }>()
const emit = defineEmits<{ settings: [] }>()
const tl = useTimeline()
const { doc, selection, zoom, frozenPeriod } = tl
const session = useSession()

const scroller = ref<HTMLElement>()
const content = ref<HTMLElement>()
const svg = ref<SVGSVGElement>()
const view = ref({ w: 0, h: 0 })
// Une demi-fenêtre de fond autour de la page : on la pousse jusqu'au milieu de l'écran, pas au-delà.
const pad = computed(() => ({ x: Math.round(view.value.w / 2), y: Math.round(view.value.h / 2) }))

const draw = (t: Timeline) => layout(t, { measure: tl.measure, period: tl.period(), today: tl.today, addRow: true })
const l = computed(() => {
  void tl.fontsTick.value
  return draw(doc.value)
})
const html = computed(() => svgInner(l.value, { interactive: true, selected: selection.value }))

// --- Les autres participants d'une session : leur pointeur, et le contour de leur sélection ---

const pointers = computed(() => session.others.value.filter(o => o.p))
// Le contour se mesure sur le dessin (getBBox, en coordonnées de la page) : après chaque rendu.
const outlines = ref<{ id: string, color: string, x: number, y: number, w: number, h: number }[]>([])
watch([html, session.others], () => {
  outlines.value = session.others.value.flatMap((o) => {
    const els = o.s ? [...svg.value?.querySelectorAll<SVGGraphicsElement>(`[data-kind="${o.s.kind}"][data-projet="${o.s.projet}"][data-index="${o.s.index}"]`) ?? []] : []
    if (!els.length) return []
    const b = els.map(e => e.getBBox())
    const x = Math.min(...b.map(r => r.x))
    const y = Math.min(...b.map(r => r.y))
    return [{ id: o.id, color: o.color, x, y, w: Math.max(...b.map(r => r.x + r.width)) - x, h: Math.max(...b.map(r => r.y + r.height)) - y }]
  })
}, { flush: 'post' })

// --- Zoom et cadrage ---

const clamp = (s: number) => Math.min(ZOOM.max, Math.max(ZOOM.min, s))
const free = () => ({
  x: props.inset.left,
  y: props.inset.top,
  w: view.value.w - props.inset.left - props.inset.right,
  h: view.value.h - props.inset.top - props.inset.bottom,
})

/** Zoome en gardant sous (px, py), coordonnées dans le canevas, le même point de la page. */
async function zoomAt(next: number, px: number, py: number) {
  const box = scroller.value!
  const s0 = zoom.value
  const ax = (box.scrollLeft + px - pad.value.x) / s0
  const ay = (box.scrollTop + py - pad.value.y) / s0
  zoom.value = clamp(next)
  await nextTick()
  box.scrollLeft = pad.value.x + ax * zoom.value - px
  box.scrollTop = pad.value.y + ay * zoom.value - py
}
function zoomTo(s: number) {
  const f = free()
  return zoomAt(s, f.x + f.w / 2, f.y + f.h / 2)
}
const zoomBy = (k: number) => zoomTo(zoom.value * k)

/** Toute la page dans la zone libre, centrée. */
async function fit() {
  const f = free()
  zoom.value = clamp(Math.min(f.w / l.value.width, f.h / l.value.height))
  await nextTick()
  const box = scroller.value!
  box.scrollLeft = pad.value.x + (l.value.width * zoom.value) / 2 - (f.x + f.w / 2)
  box.scrollTop = pad.value.y + (l.value.height * zoom.value) / 2 - (f.y + f.h / 2)
}
watch(tl.replaced, () => fit())
defineExpose({ fit, zoomTo, zoomBy, menuFromKeys: () => menuFromKeys() })

const local = (e: { clientX: number, clientY: number }) => {
  const r = scroller.value!.getBoundingClientRect()
  return [e.clientX - r.left, e.clientY - r.top] as const
}

// Ctrl (ou Cmd) + molette, et le pincement du trackpad que Chrome et Firefox livrent ainsi.
let pinchWheel = 0
function wheel(e: WheelEvent) {
  if (!e.ctrlKey && !e.metaKey) return
  e.preventDefault()
  pinchWheel = performance.now()
  // Un cran de souris (deltaY ≈ 100, borné à 25) zoome d'environ ×1,28 ; le pincement, à petits deltas, reste progressif.
  const dy = Math.max(-25, Math.min(25, e.deltaY * (e.deltaMode === 1 ? 16 : 1)))
  zoomAt(zoom.value * Math.exp(-dy / 100), ...local(e))
}
// Safari peut livrer le pincement en événements gesture* : sans preventDefault, il zoome toute la
// page. On n'en tient compte que si aucune molette avec Ctrl ne vient d'arriver, pour ne pas zoomer deux fois.
let gestureFrom = 1
function gesture(e: Event) {
  e.preventDefault()
  const g = e as Event & { scale: number, clientX?: number, clientY?: number }
  if (e.type === 'gesturestart') gestureFrom = zoom.value
  else if (performance.now() - pinchWheel > 200) {
    const f = free()
    const [px, py] = g.clientX === undefined ? [f.x + f.w / 2, f.y + f.h / 2] : local(g as { clientX: number, clientY: number })
    zoomAt(gestureFrom * g.scale, px, py)
  }
}

// --- Déplacer la vue ---

const space = ref(false)
const panning = ref(false)
let pan: { x: number, y: number, left: number, top: number } | null = null

// Bouton du milieu, Espace + bouton gauche, ou bouton gauche sur le fond (au doigt, le défilement
// natif s'en charge). Un appui sur le fond désélectionne : retour aux réglages de la timeline.
function panStart(e: PointerEvent) {
  const ground = e.target === scroller.value || e.target === content.value
  if (ground) selection.value = null
  if (!(e.button === 1 || (e.button === 0 && (space.value || (ground && e.pointerType !== 'touch'))))) return
  e.preventDefault()
  e.stopPropagation()
  const box = scroller.value!
  pan = { x: e.clientX, y: e.clientY, left: box.scrollLeft, top: box.scrollTop }
  panning.value = true
  box.setPointerCapture(e.pointerId)
}
function panMove(e: PointerEvent) {
  if (!pan) return
  scroller.value!.scrollLeft = pan.left - (e.clientX - pan.x)
  scroller.value!.scrollTop = pan.top - (e.clientY - pan.y)
}
function panEnd() {
  pan = null
  panning.value = false
}

// Espace reste aux champs et aux boutons atteints au clavier (Tab). Un bouton cliqué à la souris
// garde le focus : Espace le lui retire et déplace la vue, au lieu de relancer le bouton.
let byPointer = false
function spaceKey(e: KeyboardEvent) {
  if (e.key === 'Tab') byPointer = false
  if (e.code !== 'Space') return
  const el = e.target as HTMLElement
  const busy = el.closest('input, textarea, select, [contenteditable]')
    || (el.closest('button, a') && !byPointer)
    || document.querySelector('dialog[open], :popover-open')
    || scroller.value?.closest('[inert]')
  if (busy) { space.value = false; return }
  e.preventDefault()
  if (el.closest('button, a')) el.blur()
  space.value = e.type === 'keydown'
}
const pointed = () => { byPointer = true }
const release = () => { space.value = false }

let observer: ResizeObserver | undefined
onMounted(() => {
  const box = scroller.value!
  observer = new ResizeObserver(async ([entry]) => {
    const { width: w, height: h } = entry!.contentRect
    if (!w || !h) return
    const first = !view.value.w
    const before = pad.value
    view.value = { w, h }
    await nextTick()
    if (first) return fit()
    // La page reste où elle était quand la fenêtre change de taille.
    box.scrollLeft += pad.value.x - before.x
    box.scrollTop += pad.value.y - before.y
  })
  observer.observe(box)
  box.addEventListener('gesturestart', gesture)
  box.addEventListener('gesturechange', gesture)
  window.addEventListener('keydown', spaceKey)
  window.addEventListener('keyup', spaceKey)
  window.addEventListener('blur', release)
  window.addEventListener('pointerdown', pointed, true)
})
onBeforeUnmount(() => {
  observer?.disconnect()
  window.removeEventListener('keydown', spaceKey)
  window.removeEventListener('keyup', spaceKey)
  window.removeEventListener('blur', release)
  window.removeEventListener('pointerdown', pointed, true)
})

// --- Modifier sur la page ---

/** Une place possible du libellé d'un jalon ou du nom d'une phase, et le centre qu'il y prend ; côté absent, dans la flèche. */
interface LabelSpot { cote?: Cote, alignement: Alignement, at: [number, number] }
type Drag =
  | { kind: 'jalon', projet: number, index: number, x0: number, moved: boolean }
  | { kind: 'libelle', ref: Sel, x0: number, y0: number, moved: boolean, from?: [number, number], spots?: LabelSpot[] }
  | { kind: 'phase', projet: number, index: number, mode: 'move' | 'start' | 'end', x0: number, debut0: number, fin0?: number, moved: boolean }
  | { kind: 'create', projet: number, x0: number, moved: boolean }
let drag: Drag | null = null
const tip = ref<{ x: number, y: number, text: string } | null>(null)
const cursor = ref('default')
const svgCursor = computed(() => (panning.value ? 'grabbing' : space.value ? 'grab' : cursor.value))
const scrollLeft = ref(0)
// Toute la cellule d'un projet le sélectionne, pas seulement les lettres de son nom.
const selectRow = (row: number) => { selection.value = row >= 0 ? { kind: 'projet', projet: row, index: row } : null }
// La colonne épinglée commence sous le titre dessiné dans l'image (y0), à l'échelle du zoom.
const columnRow = (e: MouseEvent) => rowAt((e.clientY - (e.currentTarget as Element).getBoundingClientRect().top) / zoom.value + l.value.y0)
const pick = (e: MouseEvent) => selectRow(columnRow(e))
const columnHeight = computed(() => l.value.rows.at(-1)?.bottom ?? 0)
// La colonne des projets reste visible quand la moitié de la vraie colonne passe sous le rail, tant
// qu'elle ne prend pas plus du quart du canevas (au-delà, le zoom la rendrait envahissante).
const pinned = computed(() => {
  const left = pad.value.x - scrollLeft.value
  return left + (l.value.x0 * zoom.value) / 2 < props.inset.left
    && left + (l.value.width - l.value.x0) * zoom.value > props.inset.left
    && l.value.x0 * zoom.value <= view.value.w / 4
})

function point(e: MouseEvent) {
  return new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.value!.getScreenCTM()!.inverse())
}
function refOf(target: EventTarget | null): Sel | null {
  const el = (target as Element | null)?.closest<SVGElement>('[data-kind]')
  if (!el) return null
  return { kind: el.dataset.kind as Sel['kind'], projet: Number(el.dataset.projet), index: Number(el.dataset.index) }
}
const rowAt = (y: number) => l.value.rows.findIndex(r => y >= r.top && y < r.bottom)
const inAxis = (x: number) => x >= l.value.x0 && x <= l.value.x1
// Environ 7 px d'écran pour attraper le bord d'une phase, quel que soit le zoom.
const edge = () => Math.min(10, 7 / zoom.value)

const onText = (target: EventTarget | null) => !!(target as Element | null)?.closest('text')

/** Ce que fait le glisser de la flèche d'une phase : ses bords changent son début ou sa fin, le reste la déplace. */
function phaseMode(ref: Sel, x: number): 'move' | 'start' | 'end' {
  const ph = doc.value.projets[ref.projet]!.phases[ref.index]!
  if (Math.abs(x - l.value.x(ph.debut, 0)) < edge()) return 'start'
  if (ph.fin && Math.abs(x - l.value.x(ph.fin, 1)) < edge()) return 'end'
  return 'move'
}

function down(e: PointerEvent) {
  if (e.button !== 0) return
  const ref = refOf(e.target)
  // En lecture seule, un clic ne fait que sélectionner : le panneau montre l'élément sans le modifier.
  if (tl.readonly.value) {
    selection.value = ref
    return
  }
  pressStart(e, targetAt(e))
  const p = point(e)
  if (ref) selection.value = ref
  if ((ref?.kind === 'jalon' || ref?.kind === 'phase') && onText(e.target)) {
    drag = { kind: 'libelle', ref, x0: p.x, y0: p.y, moved: false }
  }
  else if (ref?.kind === 'jalon') {
    drag = { kind: 'jalon', projet: ref.projet, index: ref.index, x0: p.x, moved: false }
  }
  else if (ref?.kind === 'phase') {
    const ph = doc.value.projets[ref.projet]!.phases[ref.index]!
    drag = { kind: 'phase', projet: ref.projet, index: ref.index, mode: phaseMode(ref, p.x), x0: p.x, debut0: toDay(ph.debut), fin0: ph.fin ? toDay(ph.fin) : undefined, moved: false }
  }
  else if (!ref) {
    const row = rowAt(p.y)
    if (row >= 0 && inAxis(p.x)) drag = { kind: 'create', projet: row, x0: p.x, moved: false }
    else selectRow(p.x < l.value.x0 ? row : -1)
  }
  if (drag) {
    frozenPeriod.value = tl.period()
    svg.value!.setPointerCapture(e.pointerId)
  }
}

function hover(e: PointerEvent) {
  const ref = refOf(e.target)
  const p = point(e)
  cursor.value = (ref?.kind === 'jalon' || ref?.kind === 'phase') && onText(e.target)
    ? 'move'
    : ref?.kind === 'jalon'
      ? 'grab'
      : ref?.kind === 'phase'
        ? (phaseMode(ref, p.x) === 'move' ? 'move' : 'ew-resize')
        : rowAt(p.y) < 0 ? 'default' : inAxis(p.x) && ref?.kind !== 'projet' ? 'crosshair' : 'pointer'
}

function move(e: PointerEvent) {
  session.pointer(point(e))
  pressEnd(e)
  if (!drag) return hover(e)
  const p = point(e)
  if (!drag.moved) {
    if ((drag.kind === 'libelle' ? Math.hypot(p.x - drag.x0, p.y - drag.y0) : Math.abs(p.x - drag.x0)) < 4 / zoom.value) return
    drag.moved = true
    tl.snapshot()
    if (drag.kind === 'create') {
      const d = tl.clampDate(l.value.dateAt(drag.x0))
      tl.pushPhase(drag.projet, d, tl.dayAfter(d))
    }
    if (drag.kind === 'libelle') {
      drag.from = labelOf(l.value, drag.ref)?.at
      drag.spots = labelSpots(drag.ref)
    }
  }
  if (drag.kind === 'libelle') return placeLabel(drag, p, e)
  const date = tl.clampDate(l.value.dateAt(p.x))
  const projet = doc.value.projets[drag.projet]!
  let label = ddmmyyyy(date)
  if (drag.kind === 'jalon') {
    projet.jalons[drag.index]!.date = date
  }
  else if (drag.kind === 'create') {
    const ph = projet.phases.at(-1)!
    const a = tl.clampDate(l.value.dateAt(drag.x0))
    const [debut, fin] = date < a ? [date, a] : [a, date]
    ph.debut = debut
    ph.fin = fin > debut ? fin : tl.dayAfter(debut)
    label = `${ddmmyyyy(ph.debut)} → ${ddmmyyyy(ph.fin)}`
  }
  else {
    const ph = projet.phases[drag.index]!
    if (drag.mode === 'start') {
      ph.debut = ph.fin && date >= ph.fin ? fromDay(toDay(ph.fin) - 1) : date
      label = ddmmyyyy(ph.debut)
    }
    else if (drag.mode === 'end') {
      ph.fin = date <= ph.debut ? tl.dayAfter(ph.debut) : date
      label = ddmmyyyy(ph.fin)
    }
    else {
      // Décalage borné à la période : la phase garde sa durée.
      const { debut, fin } = frozenPeriod.value!
      const delta = Math.min(Math.max(toDay(date) - toDay(l.value.dateAt(drag.x0)), toDay(debut) - drag.debut0), toDay(fin) - (drag.fin0 ?? drag.debut0))
      ph.debut = fromDay(drag.debut0 + delta)
      if (drag.fin0 !== undefined) ph.fin = fromDay(drag.fin0 + delta)
      label = ph.fin ? `${ddmmyyyy(ph.debut)} → ${ddmmyyyy(ph.fin)}` : ddmmyyyy(ph.debut)
    }
  }
  tip.value = { x: e.clientX + 14, y: e.clientY + 16, text: label }
}

function up(e: PointerEvent) {
  if (press) {
    clearTimeout(press.timer)
    press = null
  }
  if (drag?.kind === 'create' && !drag.moved) selection.value = null
  if (drag?.moved) {
    if (drag.kind === 'create') track('phase_ajoutee', { depuis: 'glisser' })
    else if (drag.kind === 'jalon') track('jalon_deplace')
    else if (drag.kind === 'libelle') {
      const { cote, alignement, decalage } = itemOf(drag.ref)
      if (alignement) track('libelle_place', { element: drag.ref.kind, cote: cote ?? 'dedans', alignement, ...(drag.ref.kind === 'phase' && { decalage: decalage ?? 0 }) })
    }
    else track('phase_glissee', { geste: drag.mode })
  }
  drag = null
  tip.value = null
  frozenPeriod.value = null
  if (svg.value?.hasPointerCapture(e.pointerId)) svg.value.releasePointerCapture(e.pointerId)
}

// --- Le libellé d'un jalon ou le nom d'une phase, aimanté ---

interface Placement { cote?: Cote, alignement: Alignement, decalage?: number }
const itemOf = (ref: Sel): Partial<Placement> => {
  const p = doc.value.projets[ref.projet]!
  return ref.kind === 'jalon' ? p.jalons[ref.index]! : p.phases[ref.index]!
}
/** La timeline où ce jalon ou cette phase prend cette place. */
function withPlace(t: Timeline, ref: Sel, place: Placement): Timeline {
  return {
    ...t,
    projets: t.projets.map((p, i) => (i !== ref.projet
      ? p
      : ref.kind === 'jalon'
        ? { ...p, jalons: p.jalons.map((j, k) => (k === ref.index ? { ...j, ...place } : j)) }
        : { ...p, phases: p.phases.map((f, k) => (k === ref.index ? { ...f, ...place } : f)) })),
  }
}
/**
 * Le texte d'un jalon ou d'une phase dans une mise en page : son centre, et s'il est dans la flèche
 * (sans halo). Le centre se mesure depuis le haut de la bande de sa ligne : un libellé sorti au-dessus
 * peut la faire descendre, et les places se comparent d'une mise en page à l'autre.
 */
function labelOf(lay: Layout, ref: Sel): { at: [number, number], inside: boolean } | undefined {
  const p = lay.scene.find(q => q.t === 'text' && sameRef(q.ref, ref))
  if (p?.t !== 'text') return
  const w = Math.max(...p.lines.map(line => tl.measure(line.text, line.weight, line.size, p.family)))
  const cx = p.anchor === 'middle' ? p.x : p.anchor === 'start' ? p.x + w / 2 : p.x - w / 2
  return { at: [cx, (p.lines[0]!.y + p.lines.at(-1)!.y) / 2 - lay.rows[ref.projet]!.bandTop], inside: !p.halo }
}
/**
 * Les places du libellé : au-dessus et en dessous, à gauche, au centre ou à droite ; pour une phase,
 * aussi dans sa flèche, si son nom y tient, et d'un jour à l'autre entre ces places (`shiftFrom`).
 * Une mise en page par place, une fois par geste.
 */
function labelSpots(ref: Sel): LabelSpot[] {
  const cotes: (Cote | undefined)[] = ref.kind === 'phase' ? [...COTES, undefined] : [...COTES]
  return cotes.flatMap(cote => ALIGNEMENTS.flatMap((alignement) => {
    const label = labelOf(draw(withPlace(doc.value, ref, ref.kind === 'phase' ? { cote, alignement, decalage: undefined } : { cote, alignement })), ref)
    return label && (cote || label.inside) ? [{ cote, alignement, at: label.at }] : []
  }))
}
/** Le libellé saute à la place la plus proche de son centre déplacé avec le pointeur. */
function placeLabel(d: Extract<Drag, { kind: 'libelle' }>, p: DOMPoint, e: PointerEvent) {
  if (!d.from || !d.spots?.length) return
  const [tx, ty] = [d.from[0] + p.x - d.x0, d.from[1] + p.y - d.y0]
  const best = d.spots.reduce((a, b) => (Math.hypot(b.at[0] - tx, b.at[1] - ty) < Math.hypot(a.at[0] - tx, a.at[1] - ty) ? b : a))
  const item = itemOf(d.ref)
  const decalage = d.ref.kind === 'phase' ? shiftFrom(best, tx - best.at[0]) : undefined
  if (item.cote !== best.cote || item.alignement !== best.alignement || item.decalage !== decalage) {
    Object.assign(item, { cote: best.cote, alignement: best.alignement }, d.ref.kind === 'phase' && { decalage })
  }
  const where = best.cote ? COTE_LABELS[best.cote] : 'Dans la flèche'
  const shift = decalage ? `, décalé de ${Math.abs(decalage)} j vers la ${decalage > 0 ? 'droite' : 'gauche'}` : ''
  tip.value = { x: e.clientX + 14, y: e.clientY + 16, text: `${where}, ${ALIGNEMENT_LABELS[best.alignement].toLowerCase()}${shift}` }
}
/**
 * Le décalage en jours du nom d'une phase, `r` px à côté de sa place : aimanté sur la place à moins de
 * 8 px, et nul au-delà des bords de la flèche, où le nom ne va pas.
 */
function shiftFrom(spot: LabelSpot, r: number): number | undefined {
  if (Math.abs(r) < 8 || (!spot.cote && (spot.alignement === 'gauche' ? r < 0 : spot.alignement === 'droite' && r > 0))) return
  return toDay(l.value.dateAt(spot.at[0] + r)) - toDay(l.value.dateAt(spot.at[0])) || undefined
}

/**
 * Ce que vise un point de la page : un élément, le nom d'un projet (toute sa cellule), ou une
 * partie vide d'une ligne. Lu sous le pointeur au moment du geste : un premier clic a pu
 * sélectionner, donc redessiner la page, et la cible d'origine n'est plus là.
 */
function targetAt(e: MouseEvent): MenuTarget | null {
  const p = point(e)
  const ref = refOf(document.elementFromPoint(e.clientX, e.clientY))
  const row = rowAt(p.y)
  if (ref) return { kind: 'element', ref }
  if (row >= 0 && p.x < l.value.x0) return { kind: 'element', ref: { kind: 'projet', projet: row, index: row } }
  if (row >= 0 && inAxis(p.x)) return { kind: 'row', row, date: l.value.dateAt(p.x) }
  return null
}
const projetTarget = (row: number): MenuTarget | null => (row >= 0 ? { kind: 'element', ref: { kind: 'projet', projet: row, index: row } } : null)

/** Sélectionne l'élément et place le curseur dans son nom, dans le panneau. */
function rename(ref: Sel) {
  selection.value = ref
  tl.created.value++
  track('renommer', { element: ref.kind, depuis: 'double_clic' })
}
// Double-clic sur une phase, un jalon ou le nom d'un projet : le renommer. Ailleurs sur une ligne : un jalon à cette date.
function dblOn(t: MenuTarget | null) {
  if (tl.readonly.value) return
  if (t?.kind === 'element') return rename(t.ref)
  if (!t) return
  tl.addJalon(t.row, t.date)
  track('jalon_ajoute', { depuis: 'double_clic' })
}

// --- Menu contextuel : clic droit, appui long, touche Menu ---

const contextMenu = ref<{ open: (t: MenuTarget, x: number, y: number) => void }>()
const FOND: MenuTarget = { kind: 'fond' }
// Sur le dessin, hors d'un élément ou d'une ligne, l'événement remonte au fond du canevas.
function context(e: MouseEvent, t: MenuTarget | null) {
  if (tl.readonly.value) return
  // Un appui long vient d'ouvrir le menu : Android émet aussi contextmenu.
  if (performance.now() - pressedAt < 1000) return e.preventDefault()
  if (!t) return
  e.preventDefault()
  contextMenu.value?.open(t, e.clientX, e.clientY)
}
// Fond, en-tête des dates, légende, marges : le menu de la timeline.
const ground = (e: MouseEvent) => e.defaultPrevented || context(e, FOND)
let press: { timer: ReturnType<typeof setTimeout>, x: number, y: number } | null = null
let pressedAt = -Infinity
function pressStart(e: PointerEvent, t: MenuTarget | null) {
  if (e.pointerType !== 'touch' || !t) return
  const { clientX: x, clientY: y, pointerId } = e
  press = { x, y, timer: setTimeout(() => {
    press = null
    // Le doigt n'a pas bougé : rien n'a changé, le geste en cours s'abandonne.
    drag = null
    frozenPeriod.value = null
    if (svg.value?.hasPointerCapture(pointerId)) svg.value.releasePointerCapture(pointerId)
    pressedAt = performance.now()
    contextMenu.value?.open(t, x, y)
  }, 500) }
}
function pressEnd(e?: PointerEvent) {
  if (!press || (e && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 8)) return
  clearTimeout(press.timer)
  press = null
}
/**
 * La touche Menu ou Maj+F10 : le menu de l'élément sélectionné, sous son dessin ; sans
 * sélection, celui de la timeline, en haut à gauche de sa partie visible.
 */
function menuFromKeys() {
  const s = selection.value
  if (!s) {
    const r = svg.value!.getBoundingClientRect()
    const box = scroller.value!.getBoundingClientRect()
    return contextMenu.value?.open(FOND, Math.max(r.left, box.left + props.inset.left), Math.max(r.top, box.top + props.inset.top))
  }
  const el = svg.value?.querySelector(`[data-kind="${s.kind}"][data-projet="${s.projet}"][data-index="${s.index}"]`)
  const r = (el ?? svg.value!).getBoundingClientRect()
  contextMenu.value?.open({ kind: 'element', ref: s }, r.left, r.bottom + 4)
}
</script>

<template>
  <!-- Le fond du canevas, à points ; la page de la timeline posée dessus, rail et panneau flottant au-dessus. -->
  <div
    ref="scroller"
    class="canvas-ground relative h-full overflow-auto"
    :style="{ cursor: panning ? 'grabbing' : 'grab' }"
    @pointerdown.capture="panStart"
    @pointermove="panMove"
    @pointerup="panEnd"
    @pointercancel="panEnd"
    @mousedown="$event.button === 1 && $event.preventDefault()"
    @wheel="wheel"
    @contextmenu="ground"
    @scroll="scrollLeft = scroller!.scrollLeft"
  >
    <div ref="content" class="relative w-max" :style="{ padding: `${pad.y}px ${pad.x}px` }">
      <!-- eslint-disable-next-line vue/no-v-html : balisage produit par svgInner, textes échappés -->
      <svg
        ref="svg"
        class="timeline block select-none shadow-(--shadow-float) [-webkit-touch-callout:none]"
        :viewBox="`0 0 ${l.width} ${l.height}`"
        :width="l.width * zoom"
        :height="l.height * zoom"
        :style="{ cursor: svgCursor }"
        role="img"
        :aria-label="`Timeline ${doc.titre}`"
        @pointerdown="down"
        @pointermove="move"
        @pointerup="up"
        @pointercancel="up"
        @pointerleave="session.pointer(null)"
        @dblclick="dblOn(targetAt($event))"
        @contextmenu="context($event, targetAt($event))"
        v-html="html"
      />
      <!-- La ligne d'ajout, à l'échelle de la page : dessinée hors de la scène, elle ne sort dans aucun export. -->
      <button
        v-if="l.addRow && !tl.readonly.value"
        class="add-row absolute flex origin-top-left items-center gap-2 rounded-lg border border-dashed px-4 text-[15px] font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        :style="{
          left: `${pad.x + 12 * zoom}px`,
          top: `${pad.y + (l.addRow.top + 6) * zoom}px`,
          width: `${l.width - 24}px`,
          height: `${l.addRow.bottom - l.addRow.top - 12}px`,
          transform: `scale(${zoom})`,
          color: l.palette.muted,
          '--row-ink': l.palette.ink,
        }"
        type="button"
        @click="tl.addProjet()"
      >
        <Plus :size="16" aria-hidden="true" /> Ajouter un projet
      </button>
      <!-- Les autres participants, hors de la scène : ils ne sortent dans aucun export. -->
      <div
        v-for="o in outlines"
        :key="`s-${o.id}`"
        class="pointer-events-none absolute rounded-md border-2"
        :style="{ left: `${pad.x + o.x * zoom - 4}px`, top: `${pad.y + o.y * zoom - 4}px`, width: `${o.w * zoom + 8}px`, height: `${o.h * zoom + 8}px`, borderColor: o.color }"
        aria-hidden="true"
      />
      <div
        v-for="c in pointers"
        :key="`p-${c.id}`"
        class="pointer-events-none absolute z-10 flex items-start transition-[left,top] duration-75 ease-linear"
        :style="{ left: `${pad.x + c.p![0] * zoom}px`, top: `${pad.y + c.p![1] * zoom}px`, color: c.color }"
        aria-hidden="true"
      >
        <svg width="14" height="18" viewBox="0 0 14 18" class="-mt-px -ml-px drop-shadow-sm"><path d="M1 1v14l4-4 3 6 2.5-1-3-6H13z" fill="currentColor" stroke="#fff" stroke-width="1.5" stroke-linejoin="round" /></svg>
        <span class="mt-3.5 -ml-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap text-white" :style="{ background: c.color }">{{ c.name }}</span>
      </div>
    </div>
    <!-- La colonne des projets, le même dessin cadré sur ses premiers pixels : elle reste en place
         quand la page défile vers la gauche, depuis le bord du canevas, sous le rail. -->
    <div
      v-if="pinned"
      class="absolute shadow-[6px_0_8px_-6px_rgb(43_38_34/0.25)]"
      :style="{ left: `${scrollLeft}px`, top: `${pad.y + l.y0 * zoom}px`, paddingLeft: `${inset.left}px`, background: l.background }"
    >
      <!-- eslint-disable-next-line vue/no-v-html : balisage produit par svgInner, textes échappés -->
      <svg
        class="timeline block"
        :viewBox="`0 ${l.y0} ${l.x0} ${columnHeight - l.y0}`"
        :width="l.x0 * zoom"
        :height="(columnHeight - l.y0) * zoom"
        :style="{ cursor: panning ? 'grabbing' : space ? 'grab' : 'pointer' }"
        aria-hidden="true"
        @click="pick"
        @dblclick="dblOn(projetTarget(columnRow($event)))"
        @contextmenu="context($event, projetTarget(columnRow($event)))"
        v-html="html"
      />
    </div>
    <div
      v-if="tip"
      class="pointer-events-none fixed z-10 rounded-md bg-ink px-2 py-1 text-xs font-medium text-white tabular-nums shadow"
      :style="{ left: `${tip.x}px`, top: `${tip.y}px` }"
    >
      {{ tip.text }}
    </div>
    <ContextMenu ref="contextMenu" @fit="fit" @settings="emit('settings')" />
  </div>
</template>

<style>
.timeline .sel { filter: drop-shadow(0 0 1.5px #cf4329) drop-shadow(0 0 3px rgb(207 67 41 / 0.7)); }
/* Les couleurs viennent de la palette de la timeline, adaptée à son fond. */
.add-row { border-color: color-mix(in srgb, currentColor 45%, transparent); }
.add-row:hover { border-color: currentColor; color: var(--row-ink); }
/* Des points tous les 20 px, qui suivent le défilement. */
.canvas-ground {
  background-color: var(--color-ground);
  background-image: radial-gradient(circle, var(--color-line-strong) 1px, transparent 1.5px);
  background-size: 20px 20px;
  background-attachment: local;
}
</style>
