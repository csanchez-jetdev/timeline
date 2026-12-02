/**
 * Le relais des sessions à plusieurs. Il fait suivre des messages entre les
 * membres d'un salon ; le navigateur les chiffre avant envoi, ils restent opaques
 * ici. Rien n'est stocké, rien n'est journalisé hormis le démarrage.
 *
 * Client -> relais, en JSON :
 *   { t: 'open', room, token }  ouvre le salon, ou le reprend avec son jeton
 *   { t: 'join', room }         rejoint un salon ouvert
 *   { t: 'send', to?, d }       fait suivre `d` (texte) à un membre, ou à tous les autres
 *   { t: 'kick', id }           propriétaire : exclut un membre
 *   { t: 'close' }              propriétaire : ferme le salon
 * Relais -> client :
 *   { t: 'ready', id, owner, peers? }  admis ; `peers` seulement pour le propriétaire
 *   { t: 'peer', id }    au propriétaire : un membre arrive
 *   { t: 'gone', id }    au propriétaire : un membre part ; aux membres : le propriétaire part
 *   { t: 'owner', id }   aux membres : le propriétaire revient, sous un nouvel identifiant
 *   { t: 'msg', from, d }
 *   { t: 'closed', reason }  puis la connexion se ferme
 *
 * Le salon ferme quand son propriétaire part et ne revient pas avant `grace`.
 */
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { type WebSocket, WebSocketServer } from 'ws'

/** Une timeline pèse quelques Ko : un message plus gros n'en est pas une. */
export const MAX_PAYLOAD = 1 << 20
const ID = /^[\w-]{16,64}$/

interface Member { ws: WebSocket, id: string, room?: Room, tokens: number, at: number, alive: boolean }
interface Room { id: string, token: string, owner: Member | null, members: Map<string, Member>, grace?: ReturnType<typeof setTimeout>, end: ReturnType<typeof setTimeout> }

export interface Options {
  port?: number
  /** Origines admises ; vide, toutes. La page de test du relais est toujours admise. */
  origins?: string[]
  /** Délai laissé au propriétaire pour revenir, en ms. */
  grace?: number
  /** Durée de vie maximale d'un salon, en ms. */
  maxAge?: number
  /** Membres par salon, propriétaire compris. */
  members?: number
  rooms?: number
  /** Messages par seconde et par connexion, et rafale admise. */
  rate?: number
  burst?: number
}

export function start({ port = 8787, origins = [], grace = 30_000, maxAge = 12 * 3600_000, members: maxMembers = 20, rooms: maxRooms = 1000, rate = 50, burst = 100 }: Options = {}) {
  const rooms = new Map<string, Room>()
  const all = new Set<Member>()

  const http = createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/') res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(PAGE)
    else res.writeHead(404).end()
  })
  // Un navigateur envoie toujours Origin : la vérifier empêche un autre site de se servir du relais.
  const allowed = (origin: string | undefined, host: string | undefined) => {
    if (!origin || !origins.length || origins.includes(origin)) return true
    try { return new URL(origin).host === host }
    catch { return false }
  }
  const wss = new WebSocketServer({ server: http, maxPayload: MAX_PAYLOAD, verifyClient: ({ origin, req }) => allowed(origin, req.headers.host) })

  const send = (m: Member, msg: object) => {
    if (m.ws.readyState !== m.ws.OPEN) return
    // Un membre qui ne lit plus ne fait pas grossir la mémoire du relais.
    if (m.ws.bufferedAmount > 4 * MAX_PAYLOAD) return m.ws.terminate()
    m.ws.send(JSON.stringify(msg))
  }
  const detach = (m: Member) => {
    m.room?.members.delete(m.id)
    m.room = undefined
  }
  /** Congédie un membre sans prévenir les autres. */
  const bye = (m: Member, reason: string) => {
    if (m.room?.owner === m) m.room.owner = null
    detach(m)
    send(m, { t: 'closed', reason })
    m.ws.close(1000)
  }
  function shut(room: Room, reason: string) {
    clearTimeout(room.grace)
    clearTimeout(room.end)
    rooms.delete(room.id)
    for (const m of [...room.members.values()]) bye(m, reason)
  }
  const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

  function open(m: Member, id: string, token: string) {
    let room = rooms.get(id)
    if (room) {
      if (!same(room.token, token)) return bye(m, 'taken')
      // Un rechargement : l'ancienne connexion n'est peut-être pas encore fermée.
      if (room.owner) bye(room.owner, 'replaced')
      clearTimeout(room.grace)
    }
    else {
      if (rooms.size >= maxRooms) return bye(m, 'full')
      const r: Room = { id, token, owner: null, members: new Map(), end: setTimeout(() => shut(r, 'expired'), maxAge) }
      rooms.set(id, room = r)
    }
    const peers = [...room.members.keys()]
    room.owner = m
    m.room = room
    room.members.set(m.id, m)
    send(m, { t: 'ready', id: m.id, owner: m.id, peers })
    for (const p of peers) send(room.members.get(p)!, { t: 'owner', id: m.id })
  }

  function join(m: Member, id: string) {
    const room = rooms.get(id)
    if (!room) return bye(m, 'absent')
    if (room.members.size >= maxMembers) return bye(m, 'full')
    m.room = room
    room.members.set(m.id, m)
    send(m, { t: 'ready', id: m.id, owner: room.owner?.id ?? null })
    if (room.owner) send(room.owner, { t: 'peer', id: m.id })
  }

  function leave(m: Member) {
    const room = m.room
    if (!room) return
    detach(m)
    if (room.owner === m) {
      room.owner = null
      for (const o of room.members.values()) send(o, { t: 'gone', id: m.id })
      room.grace = setTimeout(() => shut(room, 'ended'), grace)
    }
    else if (room.owner) send(room.owner, { t: 'gone', id: m.id })
  }

  function handle(m: Member, msg: any) {
    const room = m.room
    if (!room) {
      if (msg?.t === 'open' && ID.test(msg.room) && ID.test(msg.token)) return open(m, msg.room, msg.token)
      if (msg?.t === 'join' && ID.test(msg.room)) return join(m, msg.room)
      return m.ws.close(1008, 'protocol')
    }
    const owner = room.owner === m
    if (msg?.t === 'send' && typeof msg.d === 'string') {
      const out = { t: 'msg', from: m.id, d: msg.d }
      if (msg.to === undefined) for (const o of room.members.values()) { if (o !== m) send(o, out) }
      else if (typeof msg.to === 'string') { const o = room.members.get(msg.to); if (o) send(o, out) }
    }
    else if (owner && msg?.t === 'kick' && typeof msg.id === 'string') {
      const o = room.members.get(msg.id)
      if (o && o !== m) bye(o, 'kicked')
    }
    else if (owner && msg?.t === 'close') shut(room, 'ended')
    else m.ws.close(1008, 'protocol')
  }

  // Seau à jetons : `rate` par seconde, `burst` d'avance.
  function take(m: Member) {
    const now = Date.now()
    m.tokens = Math.min(burst, m.tokens + ((now - m.at) * rate) / 1000)
    m.at = now
    if (m.tokens < 1) return false
    m.tokens--
    return true
  }

  wss.on('connection', (ws) => {
    const m: Member = { ws, id: randomBytes(6).toString('base64url'), tokens: burst, at: Date.now(), alive: true }
    all.add(m)
    const hello = setTimeout(() => m.room || ws.close(1008, 'protocol'), 10_000)
    ws.on('pong', () => { m.alive = true })
    ws.on('message', (data) => {
      if (!take(m)) return ws.close(1008, 'rate')
      let msg: unknown
      try { msg = JSON.parse(String(data)) }
      catch { return ws.close(1003, 'json') }
      handle(m, msg)
    })
    ws.on('close', () => {
      clearTimeout(hello)
      all.delete(m)
      leave(m)
    })
    ws.on('error', () => {}) // la fermeture suit
  })

  // Une connexion coupée sans fermeture (câble, veille) finit par ne plus répondre au ping.
  const beat = setInterval(() => {
    for (const m of all) {
      if (!m.alive) m.ws.terminate()
      else {
        m.alive = false
        m.ws.ping()
      }
    }
  }, 30_000)

  async function close() {
    clearInterval(beat)
    for (const room of [...rooms.values()]) shut(room, 'ended')
    for (const m of all) m.ws.terminate()
    await new Promise(r => wss.close(r))
    await new Promise(r => http.close(r))
  }

  return new Promise<{ port: number, close: () => Promise<void> }>((resolve) => {
    http.listen(port, () => resolve({ port: (http.address() as AddressInfo).port, close }))
  })
}

/** La page de test : deux connexions dans un même salon, un aller-retour par le relais. */
const PAGE = `<!doctype html>
<html lang="fr">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Relais Timeline</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:36rem;margin:3rem auto;padding:0 16px;color:#2b2622}</style>
<h1>Test du relais</h1>
<p id="out">Connexion en cours…</p>
<script type="module">
const out = document.getElementById('out')
// Derrière un proxy, le relais peut vivre sous un chemin : la page s'y connecte telle qu'elle est servie.
const url = (location.origin + location.pathname).replace(/^http/, 'ws')
const rnd = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('')
const room = rnd()
const t0 = performance.now()
let opened = 0, sent = 0, done = false
const end = (text) => { if (!done) { done = true; out.textContent = text } }
const timer = setTimeout(() => end('Échec : pas de réponse du relais en 10 secondes.'), 10000)
const fail = () => end('Échec : la connexion WebSocket a été refusée ou coupée (réseau, proxy ou pare-feu).')
const owner = new WebSocket(url)
owner.onerror = fail
owner.onopen = () => { opened = performance.now() - t0; owner.send(JSON.stringify({ t: 'open', room, token: rnd() })) }
owner.onmessage = (e) => {
  const m = JSON.parse(e.data)
  if (m.t === 'ready') {
    const guest = new WebSocket(url)
    guest.onerror = fail
    guest.onopen = () => guest.send(JSON.stringify({ t: 'join', room }))
    guest.onmessage = (g) => { const x = JSON.parse(g.data); if (x.t === 'msg') guest.send(JSON.stringify({ t: 'send', to: x.from, d: x.d })) }
  }
  else if (m.t === 'peer') { sent = performance.now(); owner.send(JSON.stringify({ t: 'send', to: m.id, d: 'ping' })) }
  else if (m.t === 'msg') {
    clearTimeout(timer)
    end('WebSocket fonctionne (' + url.split(':')[0] + ') : connexion en ' + Math.round(opened) + ' ms, aller-retour par le relais en ' + Math.round(performance.now() - sent) + ' ms.')
    owner.send(JSON.stringify({ t: 'close' }))
  }
}
</script>
</html>
`

if (import.meta.main) {
  const origins = (process.env.ALLOWED_ORIGIN ?? '').split(',').map(s => s.trim()).filter(Boolean)
  const relay = await start({ port: Number(process.env.PORT) || 8787, origins })
  console.log(`Relais à l'écoute sur le port ${relay.port}${origins.length ? '' : ', toutes origines admises'}`)
  // Dans un conteneur, Node est le processus 1 : sans ce gestionnaire, il ignore SIGTERM.
  for (const sig of ['SIGTERM', 'SIGINT'] as const) process.on(sig, () => relay.close().then(() => process.exit(0)))
}
