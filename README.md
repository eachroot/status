# EachRoot Status · 森邻服务状态

[English](https://status.eachroot.org/) · [简体中文](https://status.eachroot.org/zh/) · [Public JSON](https://status.eachroot.org/api/status.json)

A Cloudflare Worker probes public endpoints every five minutes. The website and JSON endpoint read the latest aggregate from a dedicated KV namespace. Opening the page or clicking Refresh never runs a probe.

## What the checks cover

| Check | Required response |
| --- | --- |
| KinPin | Health API returns 200 and reports `ok` |
| KinLink | Relay health endpoint returns 204 |
| KinTalk | NIP-11 metadata and a read-only WebSocket subscription ending in `EOSE` |
| KinTalk-kit | JavaScript response with the expected component markers |
| Ethna | HTML from a public IPNS sample and a separate DNSLink TXT lookup |
| Websites | HTTP 200 and expected title on each of six English homepages |

This is a single monitoring job. Its timings reflect its own connection. It cannot establish availability in every region. A problem with the public sample may also affect the Ethna check. Authentication, pairing, storage of individual sites, publishing and posting comments are outside the scope of these checks.

## Reading the data

- Each run uses a fixed UTC five-minute slot, up to four concurrent checks and a ten-second budget per check. An unsuccessful check is immediately visible. Two consecutive failed slots open an incident. A subsequent pass marks recovery.
- A missed slot interrupts the sequence. An interrupted incident ends at the last observed failure. Its actual recovery time is unknown. With no sample or after 12 minutes, current status is unknown. KV propagation can briefly delay the latest update.
- `/api/status.json` returns schema 1. All timestamps are Unix milliseconds. `checkedAt` is the scheduled slot, `asOf` the response time and `ms` the duration of that service's latest probe. HTTP status 0 means no HTTP response was recorded. Check `state` and `result` as a successful HTTP response can still fail validation.
- Each `hours` or `days` entry is `[UTC bucket start, passes, samples]`. The page shows the current bucket and up to 23 prior hours or 29 prior days. Missing intervals stay blank. Up to 60 ended incidents from the last 30 days are shown. Open incidents appear on the affected services.
- Static assets and page rendering work without client JavaScript. A visible tab with scripting enabled fetches new data every minute. The public page does not send alerts.

## Develop locally

Use Node 22 or later. The Worker and tests have no npm dependencies.

```sh
npm test
npm run probe
npx wrangler dev --local --test-scheduled
```

`npm test` rebuilds `assets.mjs` and runs offline checks. `npm run probe` makes real read-only requests to the fixed public targets, prints results and exits without writing KV. In local development, use the scheduled event simulator to collect a sample in local storage. Never send test fixtures to the live namespace.

## Release and recovery

1. Review changes through a pull request, require the tests on the reviewed commit and verify that the merged tree matches it. Run `npm test` and `npx wrangler deploy --dry-run` on that tree.
2. For an existing deployment, check the active version and existing `HISTORY` binding first. The checked-in config is for local development. Use a private deployment configuration with the existing namespace ID and the custom domain. Keep the five-minute schedule, logging settings and disabled preview URLs. Do not create a replacement namespace during an upgrade.
3. Upload `worker.mjs`, `monitor.mjs`, `public/view.mjs` and the generated `assets.mjs` as ES modules or deploy the equivalent Wrangler bundle. Verify that the reviewed version receives all traffic. Check both languages, HTTPS, JSON and advancing timestamps over two scheduler runs. No website request can trigger the scheduler.
4. If a deployment fails, roll back to the previous working version and verify the custom domain, scheduler and namespace again. Preserve `observations:v1`. Any incompatible data change needs a separate migration and recovery plan.

## 中文说明

状态页每五分钟从 Cloudflare 读取公开接口，网页刷新只读取已有结果。一次失败显示为待复查，连续两次失败记为故障，下次通过时记录恢复。采样中断时不推测恢复时间，超过十二分钟没有新记录就显示待确认。空缺时段不参与统计。

按 UTC 保存最近 24 个小时、30 个自然日的采样计数和最近 60 条已结束的故障。检查不登录账号、不发文、不发评论，也不能证明所有地区、设备或个人站点都可用。
