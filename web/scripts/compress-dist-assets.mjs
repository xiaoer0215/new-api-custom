import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'

const distDir = fileURLToPath(new URL('../dist', import.meta.url))
const compressibleExtensions = new Set([
  '.css',
  '.html',
  '.js',
  '.json',
  '.map',
  '.svg',
  '.txt',
  '.wasm',
])
const minBytes = 1024

function getExtension(file) {
  const index = file.lastIndexOf('.')
  return index >= 0 ? file.slice(index).toLowerCase() : ''
}

function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry)
    const stat = statSync(fullPath)
    if (stat.isDirectory()) {
      walk(fullPath)
      continue
    }
    if (!stat.isFile()) continue
    if (entry.endsWith('.br') || entry.endsWith('.gz')) continue
    if (stat.size < minBytes) continue
    if (!compressibleExtensions.has(getExtension(entry))) continue

    const source = readFileSync(fullPath)
    const gzipData = gzipSync(source, { level: 6 })
    const brotliData = brotliCompressSync(source, {
      params: {
        [constants.BROTLI_PARAM_QUALITY]: 6,
      },
    })

    writeFileSync(`${fullPath}.gz`, gzipData)
    writeFileSync(`${fullPath}.br`, brotliData)
  }
}

walk(distDir)
