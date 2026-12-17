import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import worker from './worker.mjs'
import { record, targets, KEY, INTERVAL, STALE } from './monitor.mjs'
import assets from './assets.mjs'

const origin = 'https://status.eachroot.org'
const now = Date.now() - 2000
function sample(result='ok', time=now, previous=null) {
  return record(previous,Object.fromEntries(targets.map(({id})=>[id,{
    status:id==='kinlink'?204:200,result:id==='kinpin'?result:'ok',ms:50
  }])),time)
}
function request(path, value, method='GET') {
  const HISTORY = { get:async(key, format) => {
    assert.equal(key,KEY)
    assert.equal(format,'json')
    if (value instanceof Error) throw value
    return value
  } }
  return worker.fetch(new Request(origin + path,{method}),{ HISTORY })
}

test('both languages render without JavaScript, link to equivalent pages and expose only local assets',async()=>{
  for (const zh of [false,true]) {
    const path = zh?'/zh/':'/'
    for (const days of [true,false]) {
      const query = days?'?range=30d':''
      const res=await request(path + query, sample())
      assert.equal(res.status,200)
      assert.equal(res.headers.get('content-language'),zh?'zh-CN':'en')
      assert.match(res.headers.get('content-security-policy'),/default-src 'none'/)
      assert.match(res.headers.get('cache-control'),/no-store/)
      const html=await res.text()
      assert(html.includes('rel="canonical" href="'+origin+path+'"'))
      assert.match(html,/rel="icon" href="\/favicon\.ico"[^>]*>\s*<link rel="icon" href="\/icon\.svg"/)
      assert(html.includes('class="locale" href="'+(zh?'/':'/zh/')+query+'"'))
      assert(html.includes(zh?'所有检查正常':'All checks passed'))
      assert.equal(html.match(/class="service"/g).length,12)
      assert.equal(html.match(/<i><\/i>/g).length,12*(days?29:23)+1)
      for (const [,url] of html.matchAll(/ (?:src|href)="([^"]+)"/g)) {
        assert(!url.includes('status.eachroot.com') && !url.includes('ethna.me/ipfs/'))
        if(url.startsWith('/')) assert.equal((await request(url, sample())).status,200,url)
      }
      assert(!html.includes('\u2197'))
    }
  }
})

test('initial, stale, failed, recovered and storage error pages are distinct',async()=>{
  const initial = await (await request('/zh/',null)).text()
  assert(initial.includes('暂无可用'))
  assert(!initial.includes('所有检查正常'))
  const stale = await (await request('/',sample('ok',now-STALE))).text()
  assert(stale.includes('out of date'))
  assert(!stale.includes('All checks passed'))
  const single = sample('timeout',now-INTERVAL*2)
  assert((await (await request('/',single)).text()).includes('Rechecking a service'))
  const down = sample('network',now-INTERVAL,single)
  const page = await (await request('/zh/',down)).text()
  assert(page.includes('持续中') && page.includes('连接失败'))
  assert((await (await request('/',sample('ok',now,down))).text()).includes('Recovered'))
  const failed = await request('/api/status.json',new Error('do not publish this'))
  assert.equal(failed.status,503)
  const body=await failed.json()
  assert.equal(body.state,'unknown')
  assert(!JSON.stringify(body).includes('do not publish'))
})

test('API reports sample time, freshness, and aggregate history only',async()=>{
  const res=await request('/api/status.json',sample())
  assert.equal(res.status,200)
  assert.match(res.headers.get('content-type'),/application\/json/)
  const value=await res.json()
  assert.equal(value.intervalSeconds,300)
  assert.equal(value.staleAfterSeconds,720)
  assert(value.asOf >= value.checkedAt)
  assert.equal(value.state,'ok')
  assert.equal(value.services.length,12)
  assert(value.services.every(s=>s.hours[0][2]===1 && !s.url))
})

test('routing never trusts arbitrary hosts, methods, query values or asset paths',async()=>{
  assert.equal((await worker.fetch(new Request('https://example.org/'),{})).status,404)
  const http=await worker.fetch(new Request('http://status.eachroot.org/zh/?range=30d'),{})
  assert.equal(http.headers.get('location'),origin+'/zh/?range=30d')
  const redirect=await request('/zh?range=30d')
  assert.equal(redirect.headers.get('location'),origin+'/zh/?range=30d')
  for(const path of ['/worker.mjs','/monitor.mjs','/api/refresh','/__scheduled','/unknown','/constructor']){
    assert.equal((await request(path)).status,404)
  }
  assert.equal((await request('/api/status.json',null,'POST')).status,405)
  assert.equal(await (await request('/',sample(),'HEAD')).text(),'')
  assert(!(await (await request('/?range=arbitrary',sample())).text()).includes('arbitrary'))
  for(const [url, source] of Object.entries(assets)){
    const res=await request(url)
    if(url !== '/favicon.ico') assert.equal(await res.text(),source)
    assert.equal(res.headers.get('x-content-type-options'),'nosniff')
  }
})

test('favicon is served as the original binary, without reading monitor history',async()=>{
  const bytes = await readFile(new URL('./public/favicon.ico',import.meta.url))
  assert.deepEqual([...bytes.subarray(0,6)], [0,0,1,0,4,0])
  for (const [i,size] of [16,32,48,64].entries()) {
    const entry = 6 + i*16
    const offset = bytes.readUInt32LE(entry+12)
    assert.equal(bytes[entry],size)
    assert.equal(bytes[entry+1],size)
    assert(offset + bytes.readUInt32LE(entry+8) <= bytes.length)
    assert.equal(bytes.toString('hex',offset,offset+8),'89504e470d0a1a0a')
    assert.equal(bytes.readUInt32BE(offset+16),size)
    assert.equal(bytes.readUInt32BE(offset+20),size)
  }
  for (const method of ['GET','HEAD']) {
    const res = await worker.fetch(new Request(origin+'/favicon.ico',{method}),{})
    assert.equal(res.status,200)
    assert.equal(res.headers.get('content-type'),'image/x-icon')
    assert.match(res.headers.get('cache-control'),/public/)
    assert.deepEqual(Buffer.from(await res.arrayBuffer()),method==='GET' ? bytes : Buffer.alloc(0))
  }
})
