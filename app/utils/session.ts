/**
 * Une session à plusieurs, dans le navigateur : les clés, le lien d'invitation et
 * le protocole, au-dessus du relais (relay/server.ts), qui ne voit passer que des
 * messages chiffrés.
 *
 * - Chacun crée à son arrivée une paire de clés ECDH P-256, perdue à la fin. Le
 *   propriétaire a en plus une paire ECDSA : l'empreinte de sa clé publique est
 *   dans le lien, dont le fragment ne part jamais vers un serveur.
 * - Un lien par droit : « Peut modifier » et « Lecture seule » diffèrent par leur
 *   secret, que l'invité prouve connaître (HMAC de sa clé publique).
 * - Le navigateur du propriétaire fait autorité. Une modification d'invité lui
 *   parvient chiffrée avec leur clé commune (ECDH, HKDF, AES-GCM). Il vérifie le
 *   droit, valide la timeline qui en résulte, l'applique et la rediffuse chiffrée
 *   avec la clé de session et signée. Un invité n'applique que ce qui est signé.
 * - Exclure une personne : nouvelle clé de session (époque suivante), envoyée à
 *   chacun des autres avec sa clé commune.
 * - Chaque message du propriétaire porte un numéro croissant, même après un
 *   rechargement : un message rejoué par le relais est ignoré.
 *
 * Fragment du lien : `#s1=<salon>.<secret>.<empreinte>`, en base64url.
 */
import * as Y from 'yjs'
import { read } from './collab.ts'
import { fromBase64url as unb64, toBase64url as b64 } from './share.ts'

export const SESSION_PREFIX = '#s1='
export type Right = 'edit' | 'read'
export interface Person { id: string, name: string, right: Right | 'owner', color: number }
export interface Link { room: string, secret: string, fp: string }
/** Un message vers le relais : `send`, `kick` ou `close` (voir relay/server.ts). */
export type ToRelay = (msg: object) => void

const subtle = globalThis.crypto.subtle
const te = new TextEncoder()
const td = new TextDecoder()
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n))
const ECDSA = { name: 'ECDSA', namedCurve: 'P-256' } as const
const ECDH = { name: 'ECDH', namedCurve: 'P-256' } as const
const SIG = { name: 'ECDSA', hash: 'SHA-256' } as const
const HMAC = { name: 'HMAC', hash: 'SHA-256' } as const
/** Ce qu'un invité applique sans le renvoyer : ce qui vient du propriétaire. */
const REMOTE = Symbol('remote')

const raw = async (k: CryptoKey) => new Uint8Array(await subtle.exportKey('raw', k))
const fingerprint = async (pub: Uint8Array) => b64(new Uint8Array(await subtle.digest('SHA-256', pub as BufferSource)))
const hmacKey = (secret: string) => subtle.importKey('raw', unb64(secret) as BufferSource, HMAC, false, ['sign', 'verify'])
const sessionKey = (bytes: Uint8Array) => subtle.importKey('raw', bytes as BufferSource, 'AES-GCM', false, ['encrypt', 'decrypt'])

/** La clé commune à deux participants : ECDH, puis HKDF salé par le salon. */
export async function pairKey(mine: CryptoKey, theirs: Uint8Array, room: string) {
  const pub = await subtle.importKey('raw', theirs as BufferSource, ECDH, false, [])
  const bits = await subtle.deriveBits({ name: 'ECDH', public: pub }, mine, 256)
  const base = await subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey'])
  return subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: te.encode(room), info: te.encode('timeline/paire') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

/** AES-GCM, IV aléatoire en tête. `aad` lie le message à son salon, son type, son époque, son numéro. */
export async function seal(key: CryptoKey, value: unknown, aad: string) {
  const iv = random(12)
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(aad) }, key, te.encode(JSON.stringify(value))))
  const out = new Uint8Array(12 + ct.length)
  out.set(iv)
  out.set(ct, 12)
  return b64(out)
}
async function unseal(key: CryptoKey, box: string, aad: string): Promise<any> {
  const b = unb64(box)
  return JSON.parse(td.decode(await subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12), additionalData: te.encode(aad) }, key, b.subarray(12))))
}

export function parseLink(hash: string): Link | null {
  if (!hash.startsWith(SESSION_PREFIX)) return null
  const [room = '', secret = '', fp = '', ...rest] = hash.slice(SESSION_PREFIX.length).split('.')
  return !rest.length && /^[\w-]{22}$/.test(room) && /^[\w-]{22}$/.test(secret) && /^[\w-]{43}$/.test(fp) ? { room, secret, fp } : null
}

/** Les messages, un à la fois, dans l'ordre : le chiffrement est asynchrone. Un message invalide est ignoré. */
function serial() {
  let chain = Promise.resolve()
  return (fn: () => unknown) => (chain = chain.then(fn).catch(() => {}))
}
/** Les mises à jour Yjs regroupées par `delay` ms : un glisser n'envoie pas un message par image. */
function batcher(delay: number, flush: (update: Uint8Array) => void) {
  let pending: Uint8Array[] = []
  let timer: ReturnType<typeof setTimeout> | undefined
  return {
    add(u: Uint8Array) {
      pending.push(u)
      timer ??= setTimeout(() => {
        timer = undefined
        const all = Y.mergeUpdates(pending)
        pending = []
        flush(all)
      }, delay)
    },
    clear() {
      clearTimeout(timer)
      timer = undefined
      pending = []
    },
  }
}
const cleanName = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 40) : '') || 'Invité'

interface Guest { id: string, key?: CryptoKey, dh?: string, right?: Right, name?: string, color?: number }
/** Ce que le propriétaire garde dans `sessionStorage` pour reprendre la session après un rechargement. */
export interface Saved {
  room: string, token: string, name: string, secrets: Record<Right, string>, key: string, epoch: number, colors: number
  sign: JsonWebKey, dh: JsonWebKey, guests: { id: string, dh: string, right: Right, name: string, color: number }[]
}
export interface OwnerEvents {
  roster?: (people: Person[]) => void
  arrival?: (person: Person) => void
  cursor?: (from: string, data: any) => void
  closed?: (reason: string) => void
}

async function importPair(jwk: JsonWebKey, alg: typeof ECDSA | typeof ECDH, uses: KeyUsage[]) {
  const { kty, crv, x, y } = jwk
  return {
    privateKey: await subtle.importKey('jwk', jwk, alg, true, uses),
    publicKey: await subtle.importKey('jwk', { kty, crv, x, y }, alg, true, alg.name === 'ECDSA' ? ['verify'] : []),
  }
}

/**
 * Le propriétaire : il ouvre le salon (`{ t: 'open', room, token }` vers le relais),
 * puis `receive` reçoit tout ce que le relais lui envoie. `ydoc` porte déjà la timeline.
 */
export async function createOwner({ ydoc, name, relay, events = {}, saved, batch = 50 }: {
  ydoc: Y.Doc, name: string, relay: ToRelay, events?: OwnerEvents, saved?: Saved, batch?: number
}) {
  const room = saved?.room ?? b64(random(16))
  const token = saved?.token ?? b64(random(16))
  const secrets = saved?.secrets ?? { edit: b64(random(16)), read: b64(random(16)) }
  const sign = saved ? await importPair(saved.sign, ECDSA, ['sign']) : await subtle.generateKey(ECDSA, true, ['sign', 'verify'])
  const dh = saved ? await importPair(saved.dh, ECDH, ['deriveBits']) : await subtle.generateKey(ECDH, true, ['deriveBits'])
  const signPub = b64(await raw(sign.publicKey))
  const dhPub = b64(await raw(dh.publicKey))
  const fp = await fingerprint(unb64(signPub))
  let keyBytes = saved ? unb64(saved.key) : random(32)
  let epoch = saved?.epoch ?? 0
  let K = await sessionKey(keyBytes)
  let colors = saved?.colors ?? 1
  // Croissant d'un rechargement à l'autre sans rien garder : la date en millièmes de ms.
  let n = Date.now() * 1000
  let me = ''
  const guests = new Map<string, Guest>()
  const queue = serial()

  const to = (id: string | undefined, msg: object) => relay({ t: 'send', ...(id ? { to: id } : {}), d: JSON.stringify(msg) })
  const signature = async (parts: unknown[]) => b64(new Uint8Array(await subtle.sign(SIG, sign.privateKey, te.encode(JSON.stringify([room, ...parts])))))
  /** À tous, chiffré avec la clé de session et signé. */
  async function broadcast(k: string, value: unknown) {
    const num = ++n
    const box = await seal(K, value, `${room}/${k}/${epoch}/${num}`)
    to(undefined, { k, e: epoch, n: num, box, sig: await signature([k, epoch, num, box]) })
  }
  /** À un invité admis, chiffré avec leur clé commune. */
  async function direct(g: Guest, k: string, value: unknown) {
    const num = ++n
    to(g.id, { k, n: num, box: await seal(g.key!, value, `${room}/${k}/${num}`) })
  }
  const state = () => ({ state: b64(Y.encodeStateAsUpdate(ydoc)) })
  const person = (g: Guest): Person => ({ id: g.id, name: g.name!, right: g.right!, color: g.color! })
  const people = (): Person[] => [{ id: me, name, right: 'owner', color: 0 }, ...[...guests.values()].filter(g => g.key).map(person)]
  async function roster() {
    events.roster?.(people())
    await broadcast('roster', { people: people() })
  }

  async function offer(id: string) {
    guests.set(id, { id })
    to(id, { k: 'offer', sign: signPub, dh: dhPub, sig: await signature(['offer', dhPub]) })
  }
  async function hello(g: Guest, m: any) {
    // Un `hello` rejoué depuis une autre connexion n'y gagnerait aucune clé, mais ferait un participant fantôme.
    if (g.key || [...guests.values()].some(o => o.dh === m.dh)) return
    const pub = unb64(m.dh)
    let right: Right | undefined
    for (const r of ['edit', 'read'] as const) {
      if (await subtle.verify(HMAC, await hmacKey(secrets[r]), unb64(m.proof) as BufferSource, pub as BufferSource)) right = r
    }
    if (!right) {
      guests.delete(g.id)
      to(g.id, { k: 'refuse' })
      relay({ t: 'kick', id: g.id })
      return
    }
    const key = await pairKey(dh.privateKey, pub, room)
    const { name: given } = await unseal(key, m.box, `${room}/hello`)
    Object.assign(g, { key, dh: m.dh, right, name: cleanName(given), color: colors++ })
    await direct(g, 'welcome', { right, e: epoch, key: b64(keyBytes), people: people(), ...state() })
    events.arrival?.(person(g))
    await roster()
  }
  async function edit(g: Guest, m: any) {
    if (!g.key) return
    const { u } = await unseal(g.key, m.box, `${room}/edit`)
    if (g.right !== 'edit') return
    const update = unb64(u)
    // Validée sur une copie : une timeline invalide ne s'applique pas, l'invité reprend l'état d'ici.
    const copy = new Y.Doc()
    Y.applyUpdate(copy, Y.encodeStateAsUpdate(ydoc))
    Y.applyUpdate(copy, update)
    if (read(copy)) Y.applyUpdate(ydoc, update, g.id)
    else await direct(g, 'state', state())
  }
  /** Après un rechargement : les invités déjà admis reprennent l'état d'ici, les nouveaux reçoivent une offre. */
  async function resume(peers: string[]) {
    for (const id of peers) {
      const known = saved?.guests.find(g => g.id === id)
      if (!known) {
        await offer(id)
        continue
      }
      const g: Guest = { ...known, key: await pairKey(dh.privateKey, unb64(known.dh), room) }
      guests.set(id, g)
      await direct(g, 'state', state())
    }
    await roster()
  }

  const updates = batcher(batch, u => queue(() => broadcast('up', { u: b64(u) })))
  ydoc.on('update', (u: Uint8Array) => updates.add(u))
  const link = (right: Right) => `${SESSION_PREFIX}${room}.${secrets[right]}.${fp}`

  return {
    room,
    token,
    /** Le fragment du lien d'un droit. */
    link,
    /** Un nouveau lien pour ce droit : l'ancien ne fait plus entrer personne. */
    renew(right: Right) {
      secrets[right] = b64(random(16))
      return link(right)
    },
    people,
    receive(m: any) {
      return queue(async () => {
        if (m.t === 'ready') {
          me = m.id
          if (saved) await resume(m.peers ?? [])
          else for (const id of m.peers ?? []) await offer(id)
        }
        else if (m.t === 'peer') await offer(m.id)
        else if (m.t === 'gone') {
          const g = guests.get(m.id)
          guests.delete(m.id)
          if (g?.key) await roster()
        }
        else if (m.t === 'msg') {
          const g = guests.get(m.from)
          if (!g) return
          const d = JSON.parse(m.d)
          if (d.k === 'hello') await hello(g, d)
          else if (d.k === 'edit') await edit(g, d)
          else if (d.k === 'cur' && g.key && d.e === epoch) events.cursor?.(g.id, await unseal(K, d.box, `${room}/cur/${epoch}`))
        }
        else if (m.t === 'closed') events.closed?.(m.reason)
      })
    },
    /** Exclut une personne : le relais la déconnecte, et la clé de session change pour les autres. */
    exclude(id: string) {
      return queue(async () => {
        if (!guests.delete(id)) return
        relay({ t: 'kick', id })
        keyBytes = random(32)
        epoch++
        K = await sessionKey(keyBytes)
        for (const g of guests.values()) if (g.key) await direct(g, 'key', { e: epoch, key: b64(keyBytes) })
        await roster()
      })
    },
    cursor(data: unknown) {
      return queue(async () => to(undefined, { k: 'cur', e: epoch, box: await seal(K, data, `${room}/cur/${epoch}`) }))
    },
    stop() {
      updates.clear()
      relay({ t: 'close' })
    },
    async save(): Promise<Saved> {
      return {
        room, token, name, secrets: { ...secrets }, key: b64(keyBytes), epoch, colors,
        sign: await subtle.exportKey('jwk', sign.privateKey),
        dh: await subtle.exportKey('jwk', dh.privateKey),
        guests: [...guests.values()].filter(g => g.key).map(g => ({ id: g.id, dh: g.dh!, right: g.right!, name: g.name!, color: g.color! })),
      }
    },
  }
}
export type Owner = Awaited<ReturnType<typeof createOwner>>

export interface GuestEvents {
  /** Admis : `ydoc` porte la timeline du propriétaire. */
  joined?: (right: Right, ydoc: Y.Doc, people: Person[]) => void
  /** L'état du propriétaire remplace le document : modification refusée, ou propriétaire revenu. */
  reset?: (ydoc: Y.Doc) => void
  roster?: (people: Person[]) => void
  refused?: () => void
  /** Le propriétaire s'est déconnecté ; s'il revient à temps, `back`. */
  away?: () => void
  back?: () => void
  cursor?: (from: string, data: any) => void
  closed?: (reason: string) => void
}

/** Un invité : il rejoint le salon (`{ t: 'join', room }` vers le relais), puis `receive` reçoit tout. */
export async function createGuest({ link, name, relay, events = {}, batch = 50 }: {
  link: Link, name: string, relay: ToRelay, events?: GuestEvents, batch?: number
}) {
  const { room } = link
  const dh = await subtle.generateKey(ECDH, false, ['deriveBits'])
  const dhPub = await raw(dh.publicKey)
  let owner: string | null = null
  let ownerKey: CryptoKey | null = null
  let P: CryptoKey | null = null
  let K: CryptoKey | null = null
  let epoch = -1
  let last = 0
  let right: Right | null = null
  let ydoc: Y.Doc | null = null
  const queue = serial()
  const toOwner = (msg: object) => owner && relay({ t: 'send', to: owner, d: JSON.stringify(msg) })
  const edits = batcher(batch, u => queue(async () => P && toOwner({ k: 'edit', box: await seal(P, { u: b64(u) }, `${room}/edit`) })))

  /** Un document neuf, à l'état du propriétaire ; seules les modifications faites ici partent. */
  function adopt(state: string) {
    edits.clear()
    ydoc?.destroy()
    const doc = new Y.Doc()
    Y.applyUpdate(doc, unb64(state), REMOTE)
    doc.on('update', (u: Uint8Array, origin: unknown) => {
      if (origin !== REMOTE && right === 'edit') edits.add(u)
    })
    return (ydoc = doc)
  }

  async function offer(d: any) {
    if (P) return
    const pub = unb64(d.sign)
    // L'empreinte du lien désigne le propriétaire : une autre offre est ignorée.
    if (await fingerprint(pub) !== link.fp) return
    const key = await subtle.importKey('raw', pub as BufferSource, ECDSA, false, ['verify'])
    if (!await subtle.verify(SIG, key, unb64(d.sig) as BufferSource, te.encode(JSON.stringify([room, 'offer', d.dh])))) return
    ownerKey = key
    P = await pairKey(dh.privateKey, unb64(d.dh), room)
    const proof = b64(new Uint8Array(await subtle.sign(HMAC, await hmacKey(link.secret), dhPub as BufferSource)))
    toOwner({ k: 'hello', dh: b64(dhPub), proof, box: await seal(P, { name }, `${room}/hello`) })
  }
  /** Un message signé par le propriétaire, à l'époque en cours et plus récent que le dernier. */
  async function signed(d: any) {
    if (!K || !ownerKey || d.e !== epoch || !(d.n > last)) return null
    if (!await subtle.verify(SIG, ownerKey, unb64(d.sig) as BufferSource, te.encode(JSON.stringify([room, d.k, d.e, d.n, d.box])))) return null
    const value = await unseal(K, d.box, `${room}/${d.k}/${d.e}/${d.n}`)
    last = d.n
    return value
  }
  /** Un message du propriétaire à cet invité seul, plus récent que le dernier. */
  async function direct(d: any) {
    if (!P || !(d.n > last)) return null
    const value = await unseal(P, d.box, `${room}/${d.k}/${d.n}`)
    last = d.n
    return value
  }

  async function fromOwner(d: any) {
    if (d.k === 'offer') return offer(d)
    if (d.k === 'refuse') return events.refused?.()
    if (d.k === 'up' || d.k === 'roster') {
      const v = await signed(d)
      if (v && d.k === 'up' && ydoc) Y.applyUpdate(ydoc, unb64(v.u), REMOTE)
      if (v && d.k === 'roster') events.roster?.(v.people)
      return
    }
    const v = await direct(d)
    if (!v) return
    if (d.k === 'welcome' && !right) {
      right = v.right
      epoch = v.e
      K = await sessionKey(unb64(v.key))
      events.joined?.(right!, adopt(v.state), v.people)
    }
    else if (d.k === 'state' && right) events.reset?.(adopt(v.state))
    else if (d.k === 'key' && v.e > epoch) {
      epoch = v.e
      K = await sessionKey(unb64(v.key))
    }
  }

  return {
    get right() { return right },
    receive(m: any) {
      return queue(async () => {
        if (m.t === 'ready') owner = m.owner
        else if (m.t === 'owner') {
          owner = m.id
          events.back?.()
        }
        else if (m.t === 'gone' && m.id === owner) {
          owner = null
          events.away?.()
        }
        else if (m.t === 'msg') {
          const d = JSON.parse(m.d)
          if (d.k === 'cur') {
            if (K && d.e === epoch) events.cursor?.(m.from, await unseal(K, d.box, `${room}/cur/${epoch}`))
          }
          else if (m.from === owner) await fromOwner(d)
        }
        else if (m.t === 'closed') events.closed?.(m.reason)
      })
    },
    cursor(data: unknown) {
      return queue(async () => K && relay({ t: 'send', d: JSON.stringify({ k: 'cur', e: epoch, box: await seal(K, data, `${room}/cur/${epoch}`) }) }))
    },
    leave() {
      edits.clear()
      ydoc?.destroy()
    },
  }
}
export type GuestSession = Awaited<ReturnType<typeof createGuest>>
