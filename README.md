# [![EachRoot Status](readme-assets/header.svg)](https://status.eachroot.org/)

**English** · [简体中文](README.zh-CN.md) · **[View live status](https://status.eachroot.org/)** · [Public JSON](https://status.eachroot.org/api/status.json) · [Troubleshooting](https://docs.eachroot.org/help/troubleshooting.html)

EachRoot checks its public services every five minutes. If the checks pass but your phone cannot send a draft, [check the paired computer](https://docs.eachroot.org/kinlink/send.html) first. The probes never sign in, pair devices, publish a post, submit comments or verify your own site.

## How to read the page

| State | What happened |
| --- | --- |
| Operational | The latest check passed from the monitor's location. Other regions may see different results. |
| Rechecking | One check failed. The next scheduled check can confirm the issue. |
| Issue | Two consecutive checks failed. The next pass records recovery. |
| Unknown | There is no sample, or the last one is at least 12 minutes old. |

For example, if the last sample was at 10:00 UTC and no more arrive, the page shows **Unknown** at 10:12. A missed slot breaks the sequence. If it interrupts an incident, the record ends at the last observed failure and the recovery time stays unknown.

A Cloudflare Worker runs the checks and stores the results in KV. Refreshing the page reads the stored snapshot. It never starts a new probe. KV updates can take time to appear.

## What the checks cover

| Check | Required response |
| --- | --- |
| KinPin | Health API returns 200 and reports `ok` |
| KinLink | Relay health endpoint returns 204 |
| KinTalk | NIP-11 metadata and a read-only WebSocket subscription ending in `EOSE` |
| KinTalk-kit | JavaScript response with the expected component markers |
| Ethna | HTML from a public IPNS sample and a separate DNSLink TXT lookup |
| Websites | HTTP 200 and expected title on each of six English homepages |

The Ethna check also depends on the availability of the sample site. The monitor runs up to four checks at once, with ten seconds per check and a fixed five-minute UTC schedule.

## Reading the data

```sh
curl -fsS https://status.eachroot.org/api/status.json
```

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
