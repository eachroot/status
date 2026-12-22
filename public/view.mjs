const HOUR = 3600000
const DAY = HOUR * 24
const escape = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const pad = n => String(n).padStart(2,'0')
const date = ms => new Date(ms).toISOString().slice(0,16).replace('T',' ') + ' UTC'
const clock = ms => new Date(ms).toISOString().slice(11,16) + ' UTC'
const day = ms => new Date(ms).toISOString().slice(0,10)

export function labels(zh) {
  const t = (a,b) => zh ? b : a
  const services = {
    kinpin: [t('KinPin hosting API','KinPin 托管接口'), 'kinpin', 'kinpin.eachroot.com/healthz',
      t('The management API must return HTTP 200 and report an OK status. This does not check sign-in or the latest snapshot of any individual site.',
        '管理接口应返回 HTTP 200 和正常状态。此检查不涉及账号登录或单个站点的快照核验。'), 'kinpin/verify'],
    kinlink: [t('KinLink device relay','KinLink 设备中继'), 'kinlink', 'kinlink.eachroot.com/healthz',
      t('The relay health endpoint must return HTTP 204. Your computer still needs to be online and paired to accept a post.',
        '中继健康检查应返回 HTTP 204。接收稿件还需要电脑在线并已完成配对。'), 'kinlink/send'],
    kintalk: [t('KinTalk comments','KinTalk 评论中继'), 'kintalk', 'kintalk.eachroot.com',
      t('Checks NIP-11 relay metadata, then opens a secure WebSocket and waits for the end of a read-only comment subscription. No comment is posted.',
        '检查 NIP-11 中继信息，再通过安全 WebSocket 发起只读订阅，等待中继返回 EOSE，表示历史消息已发送完毕。不会发布评论。'), 'kintalk/threads'],
    widget: [t('KinTalk-kit script','KinTalk-kit 评论脚本'), 'code', 'cdn.eachroot.com/kintalk/v1/comments.js',
      t('Downloads the JavaScript file and checks its media type and component markers without executing it.',
        '下载脚本，核对 JavaScript 类型和组件标记，不执行脚本。'), 'kintalk/embed'],
    gateway: [t('Ethna gateway','Ethna 公共网关'), 'globe', 'ethna.me/ipns/puremix.eth/',
      t('Checks that a public IPNS sample returns an HTML page. An unavailable sample or its upstream content can affect this result. Other sites may behave differently.',
        '访问一个公开的 IPNS 示例站点，检查网关能否返回 HTML 页面。如果示例站点或其上游内容不可用，这项检查也可能失败。此时其他站点仍可能正常访问。'), 'kinpage/domains'],
    dnslink: [t('DNSLink resolution','DNSLink 解析'), 'dns', 'dns.ethna.me/dns-query',
      t('Queries the public TXT record for _dnslink.puremix.eth and checks for an IPNS or IPFS content path.',
        '查询 _dnslink.puremix.eth 的公开 TXT 记录，核对响应中是否包含 IPNS 或 IPFS 内容路径。'), 'developers/endpoints'],
    home: [t('EachRoot website','EachRoot 官网'), 'globe', 'eachroot.org'],
    docs: [t('Documentation','文档中心'), 'book', 'docs.eachroot.org'],
    ...Object.fromEntries(['KinPage','KinPin','KinTalk','KinLink'].map(name => [
      name.toLowerCase() + '-site', [name + t(' website',' 产品页'), 'page', name.toLowerCase() + '.eachroot.org']
    ]))
  }
  return { t, services,
    status: {ok:t('Operational','正常'),checking:t('Rechecking','待复查'),down:t('Issue','异常'),unknown:t('Unknown','待确认')},
    reason: {ok:t('Passed','通过'),timeout:t('Timed out','超时'),network:t('Connection failed','连接失败'),
      http:t('Unexpected HTTP status','HTTP 状态异常'),content:t('Unexpected response','响应内容异常'),relay:t('Subscription failed','订阅失败')},
    title: {ok:t('All checks passed','所有检查正常'),checking:t('Rechecking a service','有服务待复查'),
      down:t('Service issues detected','检测到服务异常'),unknown:t('Current status unknown','当前状态待确认')}
  }
}

function icon(id) {
  const paths = {
    globe:'M12 2a10 10 0 1 0 .01 0M2 12h20M12 2c-6 5-6 15 0 20 6-5 6-15 0-20',
    code:'m7 6-6 6 6 6m10-12 6 6-6 6M14 3l-4 18',
    dns:'M3 3h18v7H3zM3 14h18v7H3zM6 6.5h2m-2 11h2',
    book:'M2 4h5q3 0 5 2 2-2 5-2h5v15h-5q-3 0-5 2-2-2-5-2H2zm10 2v15',
    page:'M2 4h20v16H2zm0 5h20M5 6.5h1m3 0h1',
    arrow:'m6 9 6 6 6-6', check:'m5 12 5 5 9-10', warning:'M12 6v8m0 4v.2',
    refresh:'M20 4v6h-6M4 20v-6h6M20 10a8 8 0 0 0-14-3M4 14a8 8 0 0 0 14 3'
  }
  if (!paths[id]) return '<img alt="" width="27" height="27" src="/'+id+'.svg">'
  return '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+paths[id]+'"/></svg>'
}

export function render(data, zh, period, now) {
  const {t,services,status,reason,title} = labels(zh)
  const days = period === '30d'
  const unit = days ? DAY : HOUR
  const length = days ? 30 : 24
  const end = Math.floor(now / unit) * unit
  const intervals = Array.from({ length }, (_, i) => end - (length - 1 - i) * unit)
  const times = intervals.map(ms => days ? day(ms) : pad(new Date(ms).getUTCHours()) + ':00')
  const route = zh ? '/zh/' : '/'
  const docs = 'https://docs.eachroot.org' + route
  const passed = data.services.filter(s => s.state === 'ok').length
  const last = data.checkedAt
  const state = data.state
  const fresh = state !== 'unknown'
  const issues = fresh ? data.services.filter(s=>s.state !== 'ok') : []
  const summary = fresh
    ? t(`${passed} of ${data.services.length} checks passed.`, `${data.services.length} 项检查中有 ${passed} 项通过。`)
    : last ? t('The latest sample is out of date. Showing historical data only.', '上次检查结果已过期，目前只显示历史数据。')
      : t('No recent sample is available. Check back shortly.', '暂无可用的检查结果，请稍后再试。')
  const heading = state === 'checking' && issues.length > 1 ? t('Rechecking services','有服务待复查') : title[state]

  function serviceRow(row) {
    const [name, glyph, address, info, guide] = services[row.id]
    const existing = new Map(row[days?'days':'hours'].map(b=>[b[0],b]))
    let ok=0, total=0
    const table = []
    const bars = intervals.map((stamp,i)=>{
      const b=existing.get(stamp)
      if(!b) return '<i></i>'
      const [,pass,count]=b
      ok+=pass
      total+=count
      const label = times[i]+' UTC · '+pass+'/'+count+t(' passed',' 通过')
      table.push('<li>'+label+'</li>')
      return '<i class="'+(pass===count?'good':pass===0?'bad':'mixed')+'" title="'+label+'"></i>'
    }).join('')
    const ratio = total ? ok + '/' + total + t(' passed',' 通过') : t('No samples','无数据')
    const latency = row.result==='ok' && fresh ? row.ms+' ms' : '—'
    const lastResult = row.result ? (row.status?'HTTP '+row.status+' · ':'')+reason[row.result] : t('No sample','暂无数据')
    const help = guide ? '<a href="'+docs+guide+'.html">'+ t('Related guide','相关指南') + '</a>' : '<a href="https://'+address+route+'">'+ t('Visit website','访问网站')+'</a>'
    const description=info || t('Checks the English homepage for HTTP 200 and the expected site title.', '检查英文首页的 HTTP 状态码是否为 200，并核对网页标题。')
    return `<details id="${row.id}" class="service" data-state="${row.state}">
      <summary>
        <span class="name"><span class="glyph">${icon(glyph)}</span>${name}</span>
        <span class="bars" role="img" aria-label="${ratio}">${bars}</span>
        <span class="time">${latency}</span>
        <span class="state"><b></b>${status[row.state]}</span>
        <span class="arrow">${icon('arrow')}</span>
      </summary>
      <div class="more">
        <p><code>${escape(address)}</code> · ${help}</p><p>${description}</p>
        <p>${t('Last result','上次结果')} · ${lastResult}${row.since && fresh?' · '+t('First failed check','首次失败')+' '+date(row.since):''}</p>
        ${table.length?`<details class="samples"><summary>${t('Sample history','历次检查结果')} · ${ratio}</summary><ul>${table.reverse().join('')}</ul></details>`:''}
      </div></details>`
  }
  function section(name, rows) {
    return `<section class="group"><h3>${name}</h3>${rows.map(serviceRow).join('')}</section>`
  }
  const incidents = data.incidents || []
  return `<section class="hero" data-state="${state}">
    <div class="intro">
      <div class="signal"><span>${icon(state==='ok'?'check':'warning')}</span>${t('System status','系统运行状态')}</div>
      <h1>${heading}</h1>
      <p>${summary} ${t('Checks run every 5 minutes.', '每 5 分钟检查一次。')}</p>
      ${issues.length?'<p class="affected">'+issues.map(r=>'<a href="#'+r.id+'">'+services[r.id][0]+' · '+reason[r.result]+'</a>').join(' ')+'</p>':''}
    </div>
    <img class="tower" alt="" src="/tower.svg" width="356" height="174">
  </section>
  <div class="toolbar">
    <span>${t('Last check','最近检查')} <strong>${last?date(last):'—'}</strong></span>
    <button type="button" id="refresh" hidden>${icon('refresh')} ${t('Refresh','刷新')}</button>
  </div>
  <div class="section-title">
    <h2>${t('Check history','检查记录')}</h2>
    <nav class="ranges" aria-label="${t('Time range','时间范围')}">
      <a href="${route}" ${days?'':'aria-current="page"'}>${t('24 hours','24 小时')}</a>
      <a href="${route}?range=30d" ${days?'aria-current="page"':''}>${t('30 days','30 天')}</a>
    </nav>
  </div>
  <div class="caption">
    <span>${t('Service','服务')}</span>
    <span class="scale"><span>${days?day(intervals[0]):clock(intervals[0])}</span><span>${t('Now','现在')}</span></span>
    <span>${t('Last response','最近响应')}</span><span>${t('Status','状态')}</span>
  </div>
  ${section(t('Public services','公共服务'),data.services.filter(r=>services[r.id][3]))}
  ${section(t('Websites and docs','官网与文档'),data.services.filter(r=>!services[r.id][3]))}
  <div class="legend">
    <span><i class="good"></i>${t('Passed','通过')}</span>
    <span><i class="mixed"></i>${t('Some failed','部分失败')}</span>
    <span><i class="bad"></i>${t('Failed','失败')}</span>
    <span><i></i>${t('No samples','无采样')}</span>
  </div>
  <p class="explainer">${days?t('Each bar covers one UTC day.', '每格代表一个 UTC 自然日。'):t('Each bar covers one UTC hour.', '每格代表一小时，时间按 UTC 显示。')}
    ${t('Open a row for its scope and sample counts.', '展开某项服务，查看检查内容和次数。')}</p>
  <section class="events">
    <h2>${t('Recent incidents','近期故障')}</h2>
    ${issues.filter(s=>s.state==='down').map(s=>`<div class="event"><strong>${services[s.id][0]} · ${t('Ongoing','持续中')}</strong><p>${date(s.since)} · ${reason[s.result]}</p></div>`).join('')}
    ${incidents.map(item=>`<div class="event"><strong>${services[item.id][0]} · ${item.interrupted?t('Monitoring gap','监测中断'):t('Recovered','已恢复')}</strong><p>${date(item.start)} – ${date(item.end)} · ${reason[item.reason]}</p></div>`).join('')}
    ${!incidents.length && state!=='down'?`<p>${!fresh?t('Current results are unavailable.', '当前检查结果不可用。'):t('No confirmed incidents recorded since ','自 ')+date(Math.max(data.firstCheck,now-30*DAY))+t('.',' 起，尚无已确认的故障记录。')}</p>`:''}
  </section>
  <details class="method"><summary>${t('How do these checks work?', '如何判断服务状态？')}</summary>
    <p>${t('One Cloudflare monitoring job reads public endpoints every five minutes. The response time is measured from that job. A ten-second timeout, an unexpected reply or a network error counts as a failed check.', '监测程序在 Cloudflare 上运行，每五分钟调用一次公开接口。响应时间从监测程序发出请求时算起。超过十秒、返回内容不符合预期或网络出错均计为检查失败。')}</p>
    <p>${t('Two consecutive failed checks open an incident. The next pass marks recovery. A monitoring gap ends the observed interval without confirming a recovery. After 12 minutes without a new sample, the current status becomes unknown.', '连续两次失败后记为故障，下次通过时记为恢复。监测中断只记录至最后一次失败，不推断恢复时间。超过 12 分钟没有新数据时，当前状态显示为待确认。')}</p>
    <p>${t('History shows up to 30 UTC days and the latest 60 incidents. Missing checks are excluded. These probes do not sign in, publish content or test a particular device or every region.', '展示最近 30 个 UTC 自然日的检查和最多 60 条故障记录，缺失的采样不计入结果。检查不登录账号、不发布内容，也不代表特定设备或所有地区的体验。')}</p>
    <p><a href="${docs}help/troubleshooting.html">${t('Troubleshooting','常见问题排查')}</a> · <a href="/api/status.json">JSON API</a></p>
  </details>`
}
