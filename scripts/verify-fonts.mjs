import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

// The release copy can be checked independently with node scripts/verify-fonts.mjs dist/fonts.
const root = process.argv[2]
  ? resolve(process.argv[2])
  : fileURLToPath(new URL('../public/fonts/', import.meta.url))
function read(name) {
  const file = join(root, name)
  assert(lstatSync(file).isFile(), '字体资源必须是普通文件 ' + name)
  return readFileSync(file)
}
const hash = (data) => createHash('sha256').update(data).digest('hex')
const catalog = JSON.parse(
  readFileSync(new URL('../src/fontCatalog.json', import.meta.url), 'utf8'),
)
const resources = []
const licenseHashes = []
let bytes = 0
assert(Array.isArray(catalog) && catalog.length === 15, '缺少已审核字体')
for (const font of catalog) {
  assert(
    /^[a-z]+\.ttf$/.test(font.file) && font.license === font.file.replace(/\.ttf$/, '-OFL.txt'),
    '字体与授权文件不匹配',
  )
  const data = read(font.file)
  assert.equal(hash(data), font.sha256, font.file + ' 字体摘要不匹配')
  const license = read(font.license).toString('utf8').replaceAll('\r\n', '\n')
  assert(
    license.includes('SIL OPEN FONT LICENSE Version 1.1') && /copyright/i.test(license),
    font.license + ' 授权文件不完整',
  )
  licenseHashes.push(hash(license))
  resources.push(font.file, font.license)
  bytes += data.length
}
assert.deepEqual(readdirSync(root).sort(), resources.sort(), '发现未登记的字体资源或重名文件')
// The reviewed set binds the exact upstream revisions, weights, font digests and OFL notices.
// Update this pin only after checking every changed font against the corresponding source.
// Files are original TTFs. Only trailing whitespace and line endings of OFL texts were normalized.
const reviewed = 'aaa1158cb941498e60f8cb9f6dec65137a83db83ab05a91af70e8cd877107615'
assert.equal(
  hash(JSON.stringify([catalog, licenseHashes])),
  reviewed,
  '字体清单或授权记录与已审核版本不符',
)
console.log('字体核验通过，' + catalog.length + ' 款，' + bytes + ' 字节，逐款 OFL 1.1')
