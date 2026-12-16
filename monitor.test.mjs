import { test } from 'node:test'
import assert from 'node:assert/strict'
import { probe, targets, runChecks, record, snapshot, subscription, INTERVAL as I, DAY, HOUR, STALE } from './monitor.mjs'

const base = Date.UTC(2026, 11, 1, 5)
const service = id => targets.find(t => t.id === id)
const samples = (error = 'ok') => Object.fromEntries(targets.map(({ id }) =>
  [id, { result: id === 'kinlink' ? error : 'ok', status: 200, ms: 34 }]))
const row = (batch, t) => snapshot(batch, t).services.find(r => r.id === 'kinlink')

test('public samples do not claim success without fresh evidence', () => {
  assert.equal(snapshot(null).state, 'unknown')
  const data = record(null, samples(), base)
  assert.equal(snapshot(data, base + STALE - 1).state, 'ok')
  assert.equal(snapshot(data, base + STALE).state, 'unknown')
  assert.equal(snapshot(data, base - I).state, 'unknown')
  assert.throws(() => record(data, {}, base + I))
})

test('a single failure receives a second check, a second failure opens an incident and a pass closes it', () => {
  let data = record(null, samples('timeout'), base)
  assert.equal(row(data, base).state, 'checking')
  assert.equal(data.incidents.length, 0)
  data = record(data, samples('http'), base + I)
  assert.equal(row(data, base + I).state, 'down')
  assert.equal(row(data, base + I).since, base)
  data = record(data, samples(), base + 2*I)
  assert.equal(row(data, base + 2*I).state, 'ok')
  assert.deepEqual(data.incidents, [{id:'kinlink', start:base, end:base+2*I, interrupted:false, reason:'http'}])
  assert.deepEqual(row(data, base + 2*I).days, [[base - 5*HOUR, 1, 3]])
})

test('samples expire, duplicates are ignored and a gap does not invent recovery', () => {
  let data = record(null, samples('timeout'), base)
  assert.strictEqual(record(data, samples(), base), data)
  assert.strictEqual(record(data, samples(), base-I), data)
  data = record(data, samples('timeout'), base+2*I)
  assert.equal(row(data, base+2*I).state, 'checking')
  data = record(data, samples('timeout'), base+3*I)
  data = record(data, samples(), base+8*I)
  assert.equal(data.incidents[0].interrupted, true)
  assert.equal(data.incidents[0].end, base+3*I)
  for (let i=1; i<=31; i++) data = record(data, samples(), base+i*DAY)
  assert.equal(data.incidents.length, 0)
  assert.equal(data.rows.kinlink.days.length, 30)
  assert.equal(data.rows.kinlink.hours.length, 1)
  assert.equal(data.first, base)
})

test('wrong response, malformed JSON, redirects and network errors fail independently', async () => {
  for (const [id, body, code, result] of [
    ['kinpin', 'bad', 200, 'content'], ['kinpin', '{"status":"failed"}', 200, 'content'],
    ['kinlink', '', 200, 'http'], ['kinlink', null, 204, 'ok'], ['gateway', 'blocked', 200, 'content'],
    ['widget', 'try later', 503, 'http'], ['home', '', 301, 'http'], ['kintalk', '{}', 200, 'content'],
    ['docs', '<title>404</title>', 200, 'content'], ['dnslink','{"Answer":[]}',200,'content']
  ]) {
    const actual = await probe(service(id), { fetch:async (_,opts) => {
      assert.equal(opts.redirect, 'manual')
      return new Response(body, { status:code, headers:{'Content-Type':'text/html'} })
    } })
    assert.equal(actual.result,result)
  }
  const outcome = await runChecks({ fetch:async url => {
    if (url.includes('kinpin.eachroot.com')) return Response.json({status:'ok'})
    throw new Error('private failure diagnostics')
  } })
  assert.equal(outcome.kinpin.result,'ok')
  assert.equal(outcome.kinlink.result,'network')
  assert(!JSON.stringify(outcome).includes('private'))
})

test('aborted requests are timeouts and a valid NIP-11 response also requires the subscription', async () => {
  const hanging = (_, {signal}) => new Promise((_,reject) => signal.addEventListener('abort', reject))
  assert.equal((await probe(service('kinlink'), { fetch:hanging, timeout:8 })).result, 'timeout')
  const relay = await probe(service('kintalk'), {
    fetch:async () => Response.json({supported_nips:[11]}),
    connect:async () => { throw new Error('relay') }
  })
  assert.equal(relay.result, 'relay')
})

test('the sole WebSocket messages are a dedicated read subscription and its close', async () => {
  const sent = []
  const socket = Object.assign(new EventTarget(), {
    accept(){}, close(){}, send(s){sent.push(JSON.parse(s))}
  })
  const run = subscription(socket, new AbortController().signal)
  assert.equal(sent[0][0],'REQ')
  assert.deepEqual(sent[0][2].kinds,[1111])
  assert(sent[0][2]['#I'][0].startsWith('https://status.eachroot.org/'))
  socket.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(['EOSE',sent[0][1]])}))
  await run
  assert.deepEqual(sent.map(m=>m[0]),['REQ','CLOSE'])
})
