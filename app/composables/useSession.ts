import type { ItemRef } from '~/utils/layout'
import type { GuestSession, Owner, Person, Right, Saved, ToRelay } from '~/utils/session'
import type { Link } from '~/utils/share'
import { track, trackError } from '~/utils/track'

/*
 * La session à plusieurs de l'onglet : la connexion au relais, le protocole chiffré
 * (utils/session.ts) et le document partagé, branché sur l'éditeur par
 * `useTimeline().attach`. Yjs et le protocole ne se chargent qu'à l'ouverture d'une
 * session.
 *
 * Le propriétaire garde dans `sessionStorage` de quoi reprendre la session après un
 * rechargement de moins de 30 s, le délai que le relais lui laisse ; l'invité, le lien
 * qui l'a fait entrer. Une connexion coupée se reprend seule pendant ce délai.
 */
type View = 'demarrer' | 'session' | 'rejoindre' | 'terminee'
type Stored = { role: 'owner', id: string | null, ends: number, at?: number, saved: Saved } | { role: 'guest', link: Link, name: string }

const KEY = 'timeline:session'
const NAME_KEY = 'timeline:nom'
const GRACE = 30_000
export const DUREES = [30, 60, 120, 240]
const PALETTE = ['#cf4329', '#2563eb', '#0f766e', '#9333ea', '#b45309', '#db2777', '#4d7c0f', '#0e7490']
const ANIMAUX = ['Renard', 'Loutre', 'Hibou', 'Lynx', 'Héron', 'Castor', 'Faucon', 'Chamois', 'Blaireau', 'Martinet', 'Salamandre', 'Mésange']
const TEINTES = ['orange', 'turquoise', 'indigo', 'corail', 'émeraude', 'ocre', 'lilas', 'cerise', 'ardoise', 'safran']

const OWNER_END: Record<string, string> = {
  arret: 'Partage arrêté. La timeline reste enregistrée dans ce navigateur.',
  duree: 'La durée prévue est écoulée : le partage est arrêté.',
  ailleurs: 'Le partage est arrêté : une autre timeline est ouverte.',
  replaced: 'La session continue dans un autre onglet.',
  coupee: 'La connexion au relais a été coupée : le partage est arrêté.',
  injoignable: 'Le relais est injoignable depuis ce réseau : le partage n\'a pas pu démarrer.',
  full: 'Le relais est complet : réessayez plus tard.',
  erreur: 'Ce navigateur ne permet pas de démarrer une session.',
}
const OWNER_ERRORS = ['coupee', 'injoignable', 'full', 'erreur']
const GUEST_END: Record<string, string> = {
  ended: 'La session est terminée.',
  kicked: 'Vous ne faites plus partie de la session.',
  absent: 'Cette session est terminée, ou le lien n\'est plus valide.',
  full: 'La session est complète.',
  refusee: 'Ce lien ne fait plus entrer dans la session : demandez-en un nouveau.',
  coupee: 'La connexion au relais a été coupée.',
  injoignable: 'Le relais est injoignable depuis ce réseau.',
  quitte: 'Vous avez quitté la session.',
  erreur: 'Ce navigateur ne permet pas de rejoindre une session.',
}

const role = ref<'owner' | 'guest' | null>(null)
/** `absent` : chez l'invité, le propriétaire s'est déconnecté. */
const status = ref<'connexion' | 'active' | 'absent'>('connexion')
/** La vue de la boîte de dialogue de session ; null, fermée. */
const view = ref<View | null>(null)
const people = ref<Person[]>([])
const right = ref<Right | null>(null)
/** Chez l'invité, le nom du propriétaire. */
const host = ref('')
const links = ref<Record<Right, string> | null>(null)
const ends = ref(0)
/** Chez l'invité, la raison de la fin. */
const ended = ref('')
/** L'invité a reçu la timeline : il peut en garder une copie. */
const copyable = ref(false)
/** Par participant, son pointeur sur la page (coordonnées de la page) et sa sélection. */
interface Cursor { p: [number, number] | null, s: ItemRef | null }
const cursors = ref<Record<string, Cursor>>({})
/** Les autres participants qui montrent quelque chose. Nom et couleur viennent de la liste du propriétaire, jamais du curseur. */
const others = computed(() => people.value.flatMap((p) => {
  const c = cursors.value[p.id]
  return c && (c.p || c.s) ? [{ ...c, id: p.id, name: p.name, color: color(p.color) }] : []
}))
const mine: Cursor = { p: null, s: null }

let url = ''
let ws: WebSocket | null = null
let owner: Owner | null = null
let guest: GuestSession | null = null
let invited: Link | null = null
// Incrémenté à chaque fin : une connexion encore en cours d'ouverture voit qu'elle n'a plus lieu d'être.
let gen = 0
let timer: ReturnType<typeof setTimeout> | undefined
let retry: ReturnType<typeof setTimeout> | undefined
let since = 0
let most = 0
let lostAt = 0
let sending: ReturnType<typeof setTimeout> | undefined

const tl = useTimeline()
const modules = () => Promise.all([import('yjs'), import('~/utils/collab'), import('~/utils/session')])
const color = (n: number) => PALETTE[n % PALETTE.length]!
const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)]!
/** « de Bruno », « d'Alice ». */
const de = (name: string) => (/^[aeiouyhàâäéèêëîïôöùûü]/i.test(name) ? `d'${name}` : `de ${name}`)
const address = (fragment: string) => `${location.origin}${location.pathname}${fragment}`

function stored(): Stored | null {
  try { return JSON.parse(sessionStorage.getItem(KEY) ?? 'null') }
  catch { return null }
}
function keep(s: Stored | null) {
  try {
    if (s) sessionStorage.setItem(KEY, JSON.stringify(s))
    else sessionStorage.removeItem(KEY)
  }
  catch { /* stockage bloqué : pas de reprise après un rechargement */ }
}
/** Le nom de la dernière session, sinon un animal et une couleur. */
function defaultName() {
  try {
    const n = localStorage.getItem(NAME_KEY)
    if (n) return n
  }
  catch { /* stockage bloqué */ }
  return `${pick(ANIMAUX)} ${pick(TEINTES)}`
}
function rememberName(name: string) {
  try { localStorage.setItem(NAME_KEY, name) }
  catch { /* stockage bloqué */ }
}

function setStatus(s: typeof status.value) {
  status.value = s
  // Un invité ne modifie que s'il en a le droit et que le propriétaire est là pour recevoir.
  if (role.value === 'guest') tl.readonly.value = s !== 'active' || right.value !== 'edit'
}
function begin(r: 'owner' | 'guest') {
  gen++
  role.value = r
  people.value = []
  cursors.value = {}
  right.value = null
  since = Date.now()
  most = lostAt = 0
  setStatus('connexion')
}
function roster(p: Person[]) {
  people.value = p
  most = Math.max(most, p.length)
  // Qui arrive voit tout de suite où l'on est.
  share()
}

/** Son pointeur et sa sélection, chiffrés pour les autres ; une quinzaine d'envois par seconde au plus. */
function share() {
  sending ??= setTimeout(() => {
    sending = undefined
    if (status.value === 'active') (owner ?? guest)?.cursor({ ...mine })
  }, 60)
}
const KINDS = ['projet', 'phase', 'jalon']
const index = (v: unknown) => Number.isInteger(v) && (v as number) >= 0
/** Un curseur reçu : un participant admis l'a chiffré, mais son contenu reste à vérifier. */
function cursorFrom(from: string, d: any) {
  const p = Array.isArray(d?.p) && d.p.length === 2 && d.p.every(Number.isFinite) ? [d.p[0], d.p[1]] as [number, number] : null
  const s = d?.s && KINDS.includes(d.s.kind) && index(d.s.projet) && index(d.s.index) ? { kind: d.s.kind, projet: d.s.projet, index: d.s.index } : null
  cursors.value = { ...cursors.value, [from]: { p, s } }
}

/** Une connexion au relais. `first` : le message d'entrée ; `lost` : coupée sans que le relais l'ait fermée. */
function connect(first: object, receive: (m: any) => unknown, lost: (opened: boolean) => void): ToRelay {
  const socket = new WebSocket(url)
  let opened = false
  socket.onopen = () => {
    opened = true
    socket.send(JSON.stringify(first))
  }
  socket.onmessage = (e) => {
    let m: any
    try { m = JSON.parse(e.data) }
    catch { return }
    if (m.t === 'ready') lostAt = 0
    if (m.t === 'closed') finish(m.reason)
    else receive(m)
  }
  socket.onclose = () => {
    if (ws !== socket) return
    ws = null
    lost(opened)
  }
  ws = socket
  return (msg) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg))
  }
}
/** Une connexion perdue se reprend tant que le relais garde la place ; une première connexion refusée, non. */
function reconnect(opened: boolean, again: () => void) {
  if (!opened && !lostAt) return finish('injoignable')
  lostAt ||= Date.now()
  if (Date.now() - lostAt > GRACE - 5000) return finish('coupee')
  setStatus('connexion')
  retry = setTimeout(again, 2000)
}

async function startOwner(name: string, saved?: Saved) {
  const g = gen
  const [Y, { createBridge }, { createOwner }] = await modules()
  if (g !== gen) return
  // Le document reçoit la timeline avant que le protocole l'écoute : elle n'est pas diffusée comme une modification.
  const ydoc = new Y.Doc()
  tl.attach(createBridge(ydoc, toRaw), () => finish('ailleurs'))
  let relay: ToRelay = () => {}
  const o = await createOwner({
    ydoc, name, saved, relay: m => relay(m),
    events: {
      roster: (p) => {
        roster(p)
        save()
      },
      arrival: (p) => { tl.notice.value = { tone: 'info', text: `${p.name} a rejoint la session.` } },
      cursor: cursorFrom,
    },
  })
  if (g !== gen) return
  owner = o
  links.value = { edit: address(o.link('edit')), read: address(o.link('read')) }
  relay = connect({ t: 'open', room: o.room, token: o.token }, (m) => {
    const done = o.receive(m)
    if (m.t === 'ready') {
      done.then(() => {
        roster(o.people())
        setStatus('active')
        save()
      })
    }
  }, opened => reconnect(opened, async () => {
    // Comme après un rechargement : un document neuf, et les invités admis reprennent son état.
    if (owner === o) startOwner(name, await o.save()).catch(fail)
  }))
}
async function save() {
  const o = owner
  if (!o) return
  const saved = await o.save()
  if (owner === o) keep({ role: 'owner', id: tl.current.value, ends: ends.value, saved })
}
// Fermeture ou rechargement de l'onglet : la reprise n'est admise que dans le délai du relais.
function mark() {
  const s = stored()
  if (s?.role === 'owner' && role.value === 'owner') keep({ ...s, at: Date.now() })
}
function arm() {
  clearTimeout(timer)
  timer = setTimeout(() => finish('duree'), ends.value - Date.now())
}

async function joinAs(link: Link, name: string) {
  const g = gen
  const [, { createBridge }, { createGuest }] = await modules()
  if (g !== gen) return
  const attach = (ydoc: Parameters<typeof createBridge>[0]) => tl.attach(createBridge(ydoc, toRaw), () => finish('ailleurs'))
  let relay: ToRelay = () => {}
  const s = await createGuest({
    link, name, relay: m => relay(m),
    events: {
      joined(r, ydoc, p) {
        right.value = r
        host.value = p.find(x => x.right === 'owner')?.name ?? ''
        roster(p)
        attach(ydoc)
        if (!copyable.value) track('session_rejointe', { droit: r === 'edit' ? 'modifier' : 'lire' })
        copyable.value = true
        setStatus('active')
      },
      reset: attach,
      roster,
      refused: () => finish('refusee'),
      away: () => setStatus('absent'),
      back: () => setStatus('active'),
      cursor: cursorFrom,
    },
  })
  if (g !== gen) return
  guest = s
  relay = connect({ t: 'join', room: link.room }, (m) => {
    if (m.t === 'ready' && !m.owner) setStatus('absent')
    s.receive(m)
  }, opened => reconnect(opened, () => {
    if (guest !== s) return
    // On rentre comme à la première fois ; ce qui n'était pas encore parti est perdu, d'où la lecture seule pendant la coupure.
    tl.attach(null)
    s.leave()
    joinAs(link, name).catch(fail)
  }))
}

function fail(err: unknown) {
  trackError(err)
  finish('erreur')
}

/** Met fin à la session de cet onglet. Le propriétaire ferme le salon : les invités sont prévenus. */
function finish(reason: string) {
  const was = role.value
  if (!was) return
  gen++
  clearTimeout(timer)
  clearTimeout(retry)
  clearTimeout(sending)
  sending = undefined
  cursors.value = {}
  owner?.stop()
  guest?.leave()
  const socket = ws
  ws = null
  socket?.close()
  owner = guest = null
  role.value = null
  links.value = null
  tl.attach(null)
  tl.readonly.value = false
  keep(null)
  track('session_terminee', { role: was === 'owner' ? 'proprietaire' : 'invite', raison: reason, participants: most, minutes: Math.round((Date.now() - since) / 60_000) })
  view.value = null
  // `sortie` : l'éditeur se ferme ; `ailleurs` chez l'invité : il a ouvert une autre timeline.
  if (reason === 'sortie') return
  if (was === 'owner') tl.notice.value = { tone: OWNER_ERRORS.includes(reason) ? 'error' : 'info', text: OWNER_END[reason] ?? GUEST_END.ended! }
  else if (reason !== 'ailleurs') {
    ended.value = GUEST_END[reason] ?? GUEST_END.ended!
    view.value = 'terminee'
  }
}

let listening = false
export function useSession() {
  url ||= String(useRuntimeConfig().public.collabUrl || '')
  if (!listening && import.meta.client) {
    listening = true
    addEventListener('pagehide', mark)
    watch(tl.selection, (s) => {
      mine.s = s
      if (role.value) share()
    })
  }

  /** Le propriétaire démarre la session sur la timeline ouverte. */
  async function start(name: string, minutes: number) {
    rememberName(name)
    begin('owner')
    ends.value = Date.now() + minutes * 60_000
    arm()
    view.value = 'session'
    track('session_demarree', { minutes })
    await startOwner(name).catch(fail)
  }
  /** Après un rechargement du propriétaire : la session reprend si l'onglet revient à temps sur la même timeline. */
  function resume() {
    const s = stored()
    if (s?.role !== 'owner') return
    keep(null)
    if (!url || !s.at || Date.now() - s.at > GRACE || s.id !== tl.current.value || s.ends < Date.now()) return
    begin('owner')
    ends.value = s.ends
    arm()
    startOwner(s.saved.name, s.saved).catch(fail)
  }
  /** Un lien de session : l'éditeur affiche une timeline vide et demande un nom, sauf s'il est donné. Faux si rien n'est à faire. */
  function invite(link: Link | null, name?: string) {
    if (!link) return false
    if (!url) {
      tl.notice.value = { tone: 'error', text: 'Les sessions à plusieurs ne sont pas activées sur ce site.' }
      return false
    }
    tl.show(null, { titre: 'Session', projets: [] })
    invited = link
    copyable.value = false
    if (name) join(name)
    else view.value = 'rejoindre'
    return true
  }
  /** Après un rechargement de l'invité : il rentre avec le même lien et le même nom. */
  function rejoin() {
    const s = stored()
    return s?.role === 'guest' && invite(s.link, s.name)
  }
  async function join(name: string) {
    const link = invited
    if (!link) return
    rememberName(name)
    view.value = null
    begin('guest')
    keep({ role: 'guest', link, name })
    await joinAs(link, name).catch(fail)
  }
  function renew(r: Right) {
    if (!owner || !links.value) return
    links.value = { ...links.value, [r]: address(owner.renew(r)) }
    save()
  }

  return {
    available: !!url, role, status, view, people, right, host, links, ends, ended, copyable,
    others, color, de, defaultName, start, resume, invite, rejoin, join, renew,
    open: () => { view.value = role.value ? 'session' : 'demarrer' },
    exclude: (id: string) => owner?.exclude(id),
    /** « Arrêter le partage » ou « Quitter la session ». */
    stop: () => finish(role.value === 'owner' ? 'arret' : 'quitte'),
    /** L'éditeur se ferme. */
    leave: () => finish('sortie'),
    /** Le pointeur sur la page, en coordonnées de la page ; null, il l'a quittée. */
    pointer(at: { x: number, y: number } | null) {
      if (!role.value) return
      mine.p = at && [Math.round(at.x), Math.round(at.y)]
      share()
    },
  }
}
