import { scheduled, KEY, snapshot } from './monitor.mjs'
import { render } from './public/view.mjs'
import assets from './assets.mjs'

const hostname = 'status.eachroot.org'
const origin = 'https://' + hostname
const types = { mjs:'text/javascript', svg:'image/svg+xml', css:'text/css', ico:'image/x-icon' }
const favicon = Uint8Array.from(atob(assets['/favicon.ico']), c => c.charCodeAt(0))
const common = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer',
  'Strict-Transport-Security':'max-age=31536000',
  'Permissions-Policy':'camera=(), geolocation=(), microphone=()',
  'Cache-Control':'no-store, no-transform'
}

function page(data, zh, period) {
  const t = (en, cn) => zh ? cn : en
  const title = t('EachRoot Status','EachRoot 森邻服务状态')
  const description = t('Check the availability of KinPin, KinTalk, KinLink, Ethna and the EachRoot websites. View recent incidents and response times.',
    '查看 KinPin、KinTalk、KinLink、Ethna 和 EachRoot 各站点的检查记录、响应时间及近期故障。')
  const path = zh ? '/zh/' : '/'
  const docs = 'https://docs.eachroot.org' + path
  const eachroot = 'https://eachroot.org' + path
  const other = (zh ? '/' : '/zh/') + (period === '30d' ? '?range=30d' : '')
  const lang = t('en','zh-CN')
  const key = data.checkedAt + '-' + data.state + '-' + Math.floor(data.asOf/3600000)
  const remaining = Math.max(0,(data.checkedAt || 0) + data.staleAfterSeconds*1000 - data.asOf)
  return `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${title}</title>
  <meta name="description" content="${description}">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${description}">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${origin + path}">
  <link rel="canonical" href="${origin + path}">
  <link rel="alternate" hreflang="en" href="${origin}/">
  <link rel="alternate" hreflang="zh-CN" href="${origin}/zh/">
  <link rel="alternate" hreflang="x-default" href="${origin}/">
  <link rel="icon" href="/favicon.ico" type="image/x-icon" sizes="16x16 32x32 48x48 64x64">
  <link rel="icon" href="/icon.svg" type="image/svg+xml" sizes="any">
  <link rel="stylesheet" href="/layout.css">
  <script type="module" src="/client.mjs"></script>
</head>
<body>
  <a class="skip" href="#status">${t('Skip to status','跳至服务状态')}</a>
  <header>
    <a class="brand" href="${path}"><img src="/eachroot.svg" width="125" height="27" alt="EachRoot"><span>${t('Status','服务状态')}</span></a>
    <nav class="links" aria-label="${t('Navigation','站点导航')}">
      <a href="${docs}">${t('Documentation','文档中心')}</a>
      <a class="locale" href="${other}" lang="${t('zh-CN','en')}">${t('简体中文','English')}</a>
    </nav>
  </header>
  <div id="notice" role="status" aria-live="polite"></div>
  <main id="status" data-key="${key}" data-remaining="${remaining}">${render(data,zh,period,data.asOf)}</main>
  <footer>
    <a href="${eachroot}">${t('EachRoot','EachRoot 森邻')}</a>
    <nav class="links" aria-label="${t('Resources','相关资源')}">
      <a href="${docs}">${t('Documentation','文档中心')}</a>
      <a href="${docs}help/troubleshooting.html">${t('Troubleshooting','故障排查')}</a>
      <a href="https://github.com/eachroot/status">GitHub</a>
    </nav>
  </footer>
</body>
</html>`
}

async function respond(request, env) {
  const url = new URL(request.url)
  const path = url.pathname
  function send(body, type='text/plain', status=200, headers={}) {
    return new Response(request.method==='HEAD' ? null : body,{
      status,headers:{...common,'Content-Type':body instanceof Uint8Array ? type : type+'; charset=utf-8',...headers}
    })
  }
  if (![hostname,'localhost','127.0.0.1','[::1]'].includes(url.hostname)) return send('Not found','text/plain',404)
  if (url.protocol === 'http:' && url.hostname === hostname) return Response.redirect(origin + path + url.search,301)
  if (!['GET','HEAD'].includes(request.method)) return send('Method not allowed','text/plain',405,{Allow:'GET, HEAD'})
  if (path === '/zh') return Response.redirect(url.origin + '/zh/' + url.search,301)
  if (Object.hasOwn(assets,path)) {
    const body = path === '/favicon.ico' ? favicon : assets[path]
    return send(body,types[path.split('.').at(-1)],200,{'Cache-Control':'public, max-age=300, no-transform'})
  }
  if (path === '/robots.txt') return send('User-agent: *\nAllow: /\nSitemap: '+origin+'/sitemap.xml\n')
  if (path === '/sitemap.xml') return send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${origin}/</loc></url><url><loc>${origin}/zh/</loc></url></urlset>`,'application/xml')
  if (!['/','/zh/','/api/status.json'].includes(path)) return send('Page not found · 未找到页面','text/plain',404)

  let data, failed = false
  try {
    const value = await env.HISTORY.get(KEY, 'json')
    const asOf = Date.now()
    data = { ...snapshot(value, asOf), asOf }
  } catch {
    failed = true
    data = { ...snapshot(null), asOf:Date.now() }
    console.error({entry:'fetch',event:'history_unavailable'})
  }
  if (path === '/api/status.json') return send(JSON.stringify(data),'application/json',failed?503:200,{'Access-Control-Allow-Origin':'*'})
  const zh = path === '/zh/'
  return send(page(data,zh,url.searchParams.get('range')),'text/html',failed?503:200,{'Content-Language':zh?'zh-CN':'en'})
}

export default { scheduled, fetch:respond }
