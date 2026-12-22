# [![森邻服务状态 EachRoot Status](readme-assets/header.svg)](https://status.eachroot.org/zh/)

[English](README.md) · **简体中文** · **[查看实时状态](https://status.eachroot.org/zh/)** · [公开 JSON](https://status.eachroot.org/api/status.json) · [常见问题排查](https://docs.eachroot.org/zh/help/troubleshooting.html)

森邻每五分钟检查一次公共服务。如果各项检查都正常，手机仍然无法交稿，可以先[确认配对的电脑是否在线](https://docs.eachroot.org/zh/kinlink/send.html)。监测程序不会登录账号、配对设备、发文章或发评论，也不会逐一检查个人站点。

## 怎么看状态页

| 状态 | 含义 |
| --- | --- |
| 正常 | 最近一次检查通过。监测点与用户所在地区的网络状况可能不同。 |
| 待复查 | 一次检查失败，等待下一轮定时检查。 |
| 异常 | 连续两轮检查失败，记为故障。下次检查通过时，记录恢复时间。 |
| 待确认 | 暂无采样，或最近一次采样距今已满 12 分钟。 |

例如，最后一次采样在 UTC 10:00，之后一直没有新记录，到 10:12 就会显示「待确认」。漏采一轮后，连续失败次数要重新计算。如果采样中断时已有故障，这段故障的结束时间按最后一次检查失败的时间记录，实际恢复时间未知。

Cloudflare Worker 定时检查服务，将汇总结果写入 KV。刷新页面只读取已保存的结果，不会触发新检查。KV 同步可能略有延迟。

## 检查范围

| 检查项 | 通过条件 |
| --- | --- |
| KinPin 邻存 | 托管接口返回 HTTP 200，状态为 `ok`。 |
| KinLink 邻通 | 设备中继的健康检查返回 HTTP 204。 |
| KinTalk 邻语 | 能读取 NIP-11 元数据，WebSocket 只读订阅收到 `EOSE`。 |
| KinTalk-kit | 脚本类型正确，内容包含预期的组件标记。 |
| Ethna | 示例 IPNS 站点返回 HTML，另行查询到的 DNSLink TXT 记录也与预期相符。 |
| 网站 | 森邻官网、文档站和四个产品的英文首页都返回 HTTP 200，且标题符合预期。 |

Ethna 样例站点本身出现问题，也可能影响检查结果。监测任务按 UTC 每五分钟执行一次，最多同时检查四项，每项限时十秒。

## 读取监测数据

```sh
curl -fsS https://status.eachroot.org/api/status.json
```

- `/api/status.json` 使用第 1 版结构，时间戳为 Unix 毫秒。`checkedAt` 是计划采样时间，`asOf` 是响应时间，`ms` 是该服务最近一次检查的耗时。HTTP 状态为 0 表示未记录到 HTTP 响应。即使请求成功，内容也可能不符合预期，请同时查看 `state` 和 `result`。
- `hours` 和 `days` 的每项依次为 UTC 时段开始时间、通过次数和采样次数。页面显示含当前时段在内的最近 24 小时或 30 个自然日，缺失时段留空。最近 30 天内已结束的故障最多显示 60 条，尚未恢复的故障会列在对应的服务下方。
- 关闭 JavaScript 仍能查看页面。启用脚本且标签页可见时，页面每分钟读取一次最新结果。公开页面不发送告警。

## 本地开发

使用 Node.js 22 或更高版本。Worker 和测试均无需 npm 依赖。

```sh
npm test
npm run probe
npx wrangler dev --local --test-scheduled
```

`npm test` 重新生成 `assets.mjs` 并运行离线测试。`npm run probe` 对固定的公开地址发起真实的只读请求，输出结果后退出，不写入 KV。本地开发时，通过定时事件模拟器在本地采样。请勿将测试数据写入线上命名空间。

## 发布与恢复

1. 通过拉取请求评审改动，确认提交评审的版本已通过测试，且合并后的文件树与该版本一致。在该版本上运行 `npm test` 和 `npx wrangler deploy --dry-run`。
2. 升级前先核对当前版本和已有的 `HISTORY` 绑定。仓库内配置用于本地开发。线上使用单独的私有配置，沿用现有命名空间 ID、自定义域名、每五分钟执行一次的定时任务和日志设置，并继续禁用预览地址。升级时不要替换命名空间。
3. 以 ES 模块上传 `worker.mjs`、`monitor.mjs`、`public/view.mjs` 和生成的 `assets.mjs`，或部署等效的 Wrangler 构建产物。确认所有流量都已指向通过评审的版本，核对中英文页面、HTTPS 和 JSON，观察连续两轮调度的时间戳是否更新。
4. 部署失败时回滚至上一个正常版本，再次核对自定义域名、定时任务和命名空间。保留 `observations:v1`。涉及不兼容的数据结构变更时，单独制定迁移和恢复方案。
