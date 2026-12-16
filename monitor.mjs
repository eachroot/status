// Only the scheduler makes requests. Hosts, protocols and topics are fixed here.
export const MINUTE = 60000
export const INTERVAL = 5 * MINUTE
export const STALE = 12 * MINUTE
export const KEY = 'observations:v1'
export const HOUR = 60 * MINUTE
export const DAY = 24 * HOUR
export const targets = [
  ['kinpin', 'https://kinpin.eachroot.com/healthz', 'health'],
  ['kinlink', 'https://kinlink.eachroot.com/healthz', 'empty'],
  ['kintalk', 'https://kintalk.eachroot.com/', 'nostr'],
  ['widget', 'https://cdn.eachroot.com/kintalk/v1/comments.js', 'script'],
  ['gateway', 'https://ethna.me/ipns/puremix.eth/', 'article'],
  ['dnslink', 'https://dns.ethna.me/dns-query?name=_dnslink.puremix.eth&type=TXT', 'dns'],
  ['home', 'https://eachroot.org/', 'page', 'EachRoot'],
  ['docs', 'https://docs.eachroot.org/', 'page', 'EachRoot documentation'],
  ...['KinPage', 'KinPin', 'KinTalk', 'KinLink'].map(brand =>
    [brand.toLowerCase() + '-site', 'https://' + brand.toLowerCase() + '.eachroot.org/', 'page', brand])
].map(([id, url, kind, title]) => ({ id, url, kind, title }))

function check(condition, reason = 'content') {
  if (!condition) throw new Error(reason)
}

async function prefix(response, limit) {
  const reader = response.body?.getReader()
  if (!reader) return ''
  const decoder = new TextDecoder()
  let text = ''
  try {
    while (limit > 0) {
      const { value, done } = await reader.read()
      if (done) break
      const bytes = value.subarray(0, limit)
      text += decoder.decode(bytes, { stream: true })
      limit -= bytes.length
    }
    return text + decoder.decode()
  } finally {
    await reader.cancel().catch(() => {})
  }
}

// Wait for the end of a read-only NIP-22 subscription. Never publish an event.
export function subscription(socket, signal) {
  const id = 'eachroot-read'
  const filter = { kinds: [1111], '#I': ['https://status.eachroot.org/4174e13a-26ae-4b32-8134-c65575b42fbb/'], limit: 1 }
  return new Promise((resolve, reject) => {
    let finished = false
    const finish = ok => {
      if (finished) return
      finished = true
      signal.removeEventListener('abort', fail)
      try { if (ok) socket.send(JSON.stringify(['CLOSE', id])) } catch {}
      try { socket.close(1000, 'check complete') } catch {}
      if (ok) resolve()
      else reject(new Error('relay'))
    }
    const fail = () => finish(false)
    signal.addEventListener('abort', fail, { once: true })
    socket.addEventListener('close', fail)
    socket.addEventListener('error', fail)
    socket.addEventListener('message', ({data}) => {
      if (typeof data !== 'string' || data.length > 65536) return fail()
      try {
        const [type, key] = JSON.parse(data)
        if (type === 'EOSE' && key === id) finish(true)
        else if (type !== 'EVENT') fail()
      } catch { fail() }
    })
    if (signal.aborted) return fail()
    try {
      socket.accept()
      socket.send(JSON.stringify(['REQ', id, filter]))
    } catch { fail() }
  })
}

async function connect(url, signal) {
  const response = await fetch(url, { headers: { Upgrade: 'websocket' }, redirect: 'manual', signal })
  if (response.status !== 101 || !response.webSocket) {
    await response.body?.cancel()
    throw new Error('relay')
  }
  await subscription(response.webSocket, signal)
}

export async function probe(target, io = {}) {
  const { url, kind, title } = target
  const start = Date.now()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), io.timeout ?? 10000)
  const signal = controller.signal
  let status = 0
  let result = 'ok'
  try {
    const headers = kind === 'nostr' ? { Accept: 'application/nostr+json' } : {}
    const response = await (io.fetch ?? fetch)(url, { headers, signal, redirect: 'manual', cache: 'no-store' })
    status = response.status
    const type = (response.headers.get('content-type') || '').toLowerCase()
    if (status !== (kind === 'empty' ? 204 : 200)) {
      await response.body?.cancel()
      throw new Error('http')
    }
    const raw = await prefix(response, kind === 'script' ? 98304 : kind === 'page' ? 8192 : 16384)
    switch (kind) {
      case 'health': check(JSON.parse(raw)?.status === 'ok'); break
      case 'empty': check(!raw); break
      case 'nostr':
        check(JSON.parse(raw)?.supported_nips?.includes(11))
        await (io.connect ?? connect)(url, signal)
        break
      case 'script':
        check(/javascript/.test(type) && raw.includes('data-kintalk-comments') && raw.includes('1111'))
        break
      case 'article':
        check(type.includes('text/html') && /<title>[^<]+<\/title>/i.test(raw) && /<body\b/i.test(raw))
        break
      case 'dns':
        check(JSON.parse(raw)?.Answer?.some(a => a.type === 16 && /^"?dnslink=\/(ipns|ipfs)\/[^\s"]+/.test(a.data)))
        break
      case 'page':
        check(type.includes('text/html') && raw.match(/<title>([^<]+)<\/title>/i)?.[1].includes(title))
        break
      default: throw new Error('content')
    }
  } catch (err) {
    result = signal.aborted ? 'timeout' : err instanceof SyntaxError ? 'content'
      : ['relay', 'http', 'content'].includes(err?.message) ? err.message : 'network'
  } finally {
    clearTimeout(timer)
  }
  return { status, result, ms: Math.max(0, Date.now() - start) }
}

export async function runChecks(io) {
  const results = {}
  let next = 0
  async function runner() {
    while (next < targets.length) {
      const service = targets[next++]
      results[service.id] = await probe(service, io)
    }
  }
  await Promise.all(Array.from({length: 4}, runner))
  return results
}

function count(buckets, time, unit, size, ok) {
  const at = Math.floor(time / unit) * unit
  const kept = (buckets || []).filter(([t]) => t > at - size * unit)
  if (kept.at(-1)?.[0] !== at) kept.push([at, 0, 0])
  const last = kept.at(-1)
  if (ok) last[1]++
  last[2]++
  return kept
}

export function record(previous, samples, time) {
  if (previous && previous.at >= time) return previous
  const history = (previous?.incidents || []).filter(event => event.end >= time - DAY * 30)
  const rows = {}
  for (const { id } of targets) {
    const before = previous?.rows?.[id]
    const sample = samples[id]
    if (!sample) throw new Error('incomplete batch')
    const ok = sample.result === 'ok'
    const gap = before && time - previous.at > INTERVAL
    if (before?.failures >= 2 && (gap || ok)) {
      history.unshift({ id, start: before.since, end: gap ? previous.at : time, interrupted: !!gap, reason: before.result })
    }
    const failures = ok ? 0 : (gap ? 0 : before?.failures || 0) + 1
    rows[id] = {
      ...sample, failures,
      since: failures > 1 ? before.since : failures ? time : null,
      hours: count(before?.hours, time, HOUR, 24, ok),
      days: count(before?.days, time, DAY, 30, ok)
    }
  }
  return { at: time, first: previous?.first ?? time, rows, incidents: history.slice(0, 60) }
}

export function snapshot(data, now = Date.now()) {
  const age = data ? now - data.at : Infinity
  const fresh = age >= -MINUTE && age < STALE
  const services = targets.map(({ id }) => {
    const row = data?.rows?.[id]
    const state = !row || !fresh ? 'unknown' : row.failures > 1 ? 'down' : row.failures ? 'checking' : 'ok'
    return { id, state, ...(row || { hours: [], days: [] }) }
  })
  const state = ['unknown', 'down', 'checking'].find(s => services.some(item => item.state === s)) ?? 'ok'
  return {
    schema: 1, state, checkedAt: data?.at ?? null, firstCheck: data?.first ?? null,
    intervalSeconds: INTERVAL / 1000, staleAfterSeconds: STALE / 1000,
    services, incidents: (data?.incidents || []).filter(e => e.end >= now - 30 * DAY)
  }
}

export async function scheduled(event, env) {
  const slot = Math.floor(event.scheduledTime / INTERVAL) * INTERVAL
  const log = { entry: 'scheduled', run: slot }
  try {
    if (Date.now() - slot >= INTERVAL) return
    const prior = await env.HISTORY.get(KEY, 'json')
    if (prior && prior.at >= slot) return
    const results = await runChecks()
    if (Date.now() - slot >= INTERVAL) throw new Error('late sample')
    const updated = record(prior, results, slot)
    await env.HISTORY.put(KEY, JSON.stringify(updated))
    console.log({ ...log, event: 'sample', results })
  } catch {
    console.error({ ...log, event: 'monitor_failed' })
    throw new Error('Monitor did not persist a sample')
  }
}
