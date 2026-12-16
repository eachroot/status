import { render } from './view.mjs'

const zh = document.documentElement.lang === 'zh-CN'
const main = document.querySelector('main')
const note = document.getElementById('notice')
const range = new URLSearchParams(location.search).get('range')
let requestPending = false
let rendered = main.dataset.key
let staleAt = Date.now() + Number(main.dataset.remaining)
const button = () => document.getElementById('refresh')
button().hidden = false

function replace(data, now) {
  const open = Array.from(main.querySelectorAll('details[open]')).map(el =>
    el.id ? '#' + el.id : el.matches('.method') ? '.method' : '#' + el.closest('.service').id + ' .samples')
  const focused = document.activeElement === button()
  main.classList.remove('expired')
  main.innerHTML = render(data, zh, range, now)
  for (const selector of open) {
    const el = main.querySelector(selector)
    if (el) el.open = true
  }
  button().hidden = false
  if (focused) button().focus({preventScroll:true})
}

async function refresh(manual = false) {
  if (requestPending || document.hidden) return
  requestPending = true
  button().setAttribute('aria-busy','true')
  note.textContent = manual ? (zh?'正在读取状态…':'Updating…') : ''
  try {
    const response = await fetch('/api/status.json',{cache:'no-store', signal:AbortSignal.timeout(12000)})
    if (!response.ok) throw new Error('status')
    const data = await response.json()
    const key = data.checkedAt + '-' + data.state + '-' + Math.floor(data.asOf/3600000)
    if (key !== rendered) {
      replace(data, data.asOf)
      rendered = key
    }
    staleAt = Date.now() + (data.checkedAt || 0) + data.staleAfterSeconds*1000 - data.asOf
    note.textContent = manual ? (zh?'已获取最新记录':'Latest sample loaded') : ''
  } catch {
    if (Date.now() >= staleAt) {
      main.classList.add('expired')
      main.querySelector('h1').textContent = zh?'当前状态待确认':'Current status unknown'
      note.textContent = zh?'状态数据已过期，网络恢复后将自动重试。':'Status is out of date. Retrying when connected.'
      rendered = ''
    } else {
      note.textContent = zh?'刷新失败，保留上次记录。':'Refresh failed. Showing the previous check.'
    }
  } finally {
    requestPending = false
    button().removeAttribute('aria-busy')
  }
}
main.addEventListener('click', e => {
  if (e.target.closest('#refresh')) refresh(true)
  const link = e.target.closest('.affected a')
  if (link) document.querySelector(link.hash).open = true
})
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh() })
window.addEventListener('online', () => refresh())
setInterval(refresh, 60000)
window.addEventListener('pageshow', event => { if (event.persisted) refresh() })
