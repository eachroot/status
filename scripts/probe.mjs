import { runChecks, subscription } from '../monitor.mjs'

const samples = await runChecks({
  connect(url, signal) {
    const socket = new WebSocket(url.replace('https:', 'wss:'))
    return new Promise((resolve, reject) => {
      const fail = () => { socket.close(); reject(new Error('relay')) }
      signal.addEventListener('abort', fail, { once: true })
      socket.addEventListener('error', fail, { once: true })
      socket.addEventListener('open', () => {
        signal.removeEventListener('abort', fail)
        socket.accept = () => {}
        subscription(socket, signal).then(resolve, reject)
      })
    })
  }
})
console.table(samples)
if (Object.values(samples).some(s => s.result !== 'ok')) process.exitCode = 1
