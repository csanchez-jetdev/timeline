/**
 * Contrôles du relais, sur un port libre :
 *
 *   node relay/check.ts
 *
 * Sort en erreur au premier contrôle qui rate.
 */
import assert from 'node:assert/strict'
import WebSocket from 'ws'
import { MAX_PAYLOAD, start } from './server.ts'

const SITE = 'https://timeline.example'
const relay = await start({ port: 0, origins: [SITE], grace: 200, members: 3, rate: 20, burst: 20 })
const url = `ws://localhost:${relay.port}`
const room = () => crypto.randomUUID().replaceAll('-', '')
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

function client(origin: string | undefined = SITE) {
  const ws = new WebSocket(url, { origin })
  const queue: any[] = []
  const waiting: ((m: any) => void)[] = []
  ws.on('message', (d) => {
    const m = JSON.parse(String(d))
    const w = waiting.shift()
    if (w) w(m)
    else queue.push(m)
  })
  const opened = new Promise<void>((resolve, reject) => {
    ws.on('open', () => resolve())
    ws.on('error', reject)
  })
  const closed = new Promise<number>(r => ws.on('close', code => r(code)))
  return {
    ws, opened, closed,
    send: (m: object) => ws.send(JSON.stringify(m)),
    next: (): Promise<any> => queue.length
      ? Promise.resolve(queue.shift())
      : Promise.race([new Promise(r => waiting.push(r)), sleep(1000).then(() => { throw new Error('aucun message') })]),
    /** Vrai si rien n'arrive pendant 100 ms. */
    quiet: async () => { await sleep(100); return queue.length === 0 },
  }
}
type Client = ReturnType<typeof client>
async function owner(r: string, token = room()) {
  const c = client()
  await c.opened
  c.send({ t: 'open', room: r, token })
  const ready = await c.next()
  assert.equal(ready.t, 'ready')
  return Object.assign(c, { id: ready.id as string, token, peers: ready.peers as string[] })
}
async function guest(r: string, o?: Client & { id: string }) {
  const c = client()
  await c.opened
  c.send({ t: 'join', room: r })
  const ready = await c.next()
  assert.equal(ready.t, 'ready', JSON.stringify(ready))
  if (o) assert.deepEqual(await o.next(), { t: 'peer', id: ready.id })
  return Object.assign(c, { id: ready.id as string, owner: ready.owner as string | null })
}

// La page de test.
{
  const res = await fetch(`http://localhost:${relay.port}/`)
  assert.equal(res.status, 200)
  assert.match(await res.text(), /Test du relais/)
  assert.equal((await fetch(`http://localhost:${relay.port}/autre`)).status, 404)
}

// L'origine : un autre site est refusé ; le site, la page du relais et un client sans navigateur passent.
await assert.rejects(client('https://ailleurs.example').opened, /401/)
for (const origin of [SITE, `http://localhost:${relay.port}`, undefined]) {
  const c = client(origin)
  await c.opened
  c.ws.close()
}

// Un salon : arrivées, diffusion, envoi ciblé, plafond de membres.
{
  const r = room()
  const o = await owner(r)
  assert.deepEqual(o.peers, [])
  const a = await guest(r, o)
  assert.equal(a.owner, o.id)
  const b = await guest(r, o)
  a.send({ t: 'send', d: 'à tous' })
  assert.deepEqual(await o.next(), { t: 'msg', from: a.id, d: 'à tous' })
  assert.deepEqual(await b.next(), { t: 'msg', from: a.id, d: 'à tous' })
  assert.ok(await a.quiet(), 'l\'expéditeur ne reçoit pas son message')
  o.send({ t: 'send', to: a.id, d: 'à a' })
  assert.deepEqual(await a.next(), { t: 'msg', from: o.id, d: 'à a' })
  assert.ok(await b.quiet())
  // Trois membres au plus, propriétaire compris.
  const c = client()
  await c.opened
  c.send({ t: 'join', room: r })
  assert.deepEqual(await c.next(), { t: 'closed', reason: 'full' })

  // Seul le propriétaire exclut ou ferme.
  b.send({ t: 'kick', id: a.id })
  assert.equal(await b.closed, 1008)
  assert.deepEqual(await o.next(), { t: 'gone', id: b.id })
  const b2 = await guest(r, o)
  o.send({ t: 'kick', id: b2.id })
  assert.deepEqual(await b2.next(), { t: 'closed', reason: 'kicked' })
  await b2.closed
  assert.ok(await o.quiet(), 'une exclusion ne renvoie pas « gone »')

  // Le jeton protège le salon.
  const intrus = client()
  await intrus.opened
  intrus.send({ t: 'open', room: r, token: room() })
  assert.deepEqual(await intrus.next(), { t: 'closed', reason: 'taken' })

  // Le propriétaire recharge : il reprend le salon avec son jeton, sous un nouvel identifiant.
  o.ws.close()
  assert.deepEqual(await a.next(), { t: 'gone', id: o.id })
  const o2 = await owner(r, o.token)
  assert.deepEqual(o2.peers, [a.id])
  assert.deepEqual(await a.next(), { t: 'owner', id: o2.id })
  o2.send({ t: 'close' })
  assert.deepEqual(await a.next(), { t: 'closed', reason: 'ended' })
  assert.deepEqual(await o2.next(), { t: 'closed', reason: 'ended' })
}

// Une ancienne connexion du propriétaire encore ouverte est remplacée.
{
  const r = room()
  const o = await owner(r)
  const o2 = await owner(r, o.token)
  assert.deepEqual(await o.next(), { t: 'closed', reason: 'replaced' })
  assert.deepEqual(o2.peers, [])
  o2.send({ t: 'close' })
}

// Sans retour du propriétaire, le salon ferme ; il n'existe plus ensuite.
{
  const r = room()
  const o = await owner(r)
  const a = await guest(r, o)
  o.ws.close()
  assert.deepEqual(await a.next(), { t: 'gone', id: o.id })
  assert.deepEqual(await a.next(), { t: 'closed', reason: 'ended' })
  const late = client()
  await late.opened
  late.send({ t: 'join', room: r })
  assert.deepEqual(await late.next(), { t: 'closed', reason: 'absent' })
}

// Protocole : un message hors protocole, un texte qui n'est pas du JSON, un message trop gros, un débit trop fort.
{
  const c = client()
  await c.opened
  c.send({ t: 'send', d: 'sans salon' })
  assert.equal(await c.closed, 1008)
  const j = client()
  await j.opened
  j.ws.send('pas du JSON')
  assert.equal(await j.closed, 1003)
  const r = room()
  const o = await owner(r)
  o.ws.send('x'.repeat(MAX_PAYLOAD + 1))
  assert.equal(await o.closed, 1009)
  const o2 = await owner(r, o.token)
  for (let i = 0; i < 30; i++) o2.send({ t: 'send', d: String(i) })
  assert.equal(await o2.closed, 1008)
}

// Durée de vie maximale d'un salon.
{
  const short = await start({ port: 0, maxAge: 100 })
  const c = new WebSocket(`ws://localhost:${short.port}`)
  await new Promise(r => c.on('open', r))
  const msgs: any[] = []
  c.on('message', d => msgs.push(JSON.parse(String(d))))
  c.send(JSON.stringify({ t: 'open', room: room(), token: room() }))
  await sleep(250)
  assert.deepEqual(msgs.map(m => m.t), ['ready', 'closed'])
  assert.equal(msgs[1].reason, 'expired')
  await short.close()
}

await relay.close()
console.log('relais : contrôles passés')
