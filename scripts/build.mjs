import { readFile, writeFile, readdir } from 'node:fs/promises'

const root = new URL('../public/', import.meta.url)
const assets = {}
for (const file of (await readdir(root)).sort()) {
  const icon = file === 'favicon.ico'
  if (!icon && !/^[a-z-]+\.(css|svg|mjs)$/.test(file)) throw new Error('Unexpected asset ' + file)
  assets['/' + file] = await readFile(new URL(file,root),icon ? 'base64' : 'utf8')
}
await writeFile(new URL('../assets.mjs',import.meta.url), 'export default ' + JSON.stringify(assets) + '\n')
