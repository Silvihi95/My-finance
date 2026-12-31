import { defineConfig } from 'vite'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
export default defineConfig({
  base: './',
  plugins: [
    {
      name: 'offline',
      apply: 'build',
      closeBundle() {
        const paths = readdirSync('dist', { recursive: true, withFileTypes: true })
          .filter((f) => f.isFile())
          .map((f) => f.parentPath + '/' + f.name)
          .sort()
        const hash = createHash('sha256')
        for (const path of paths) hash.update(path).update(readFileSync(path))
        const worker = readFileSync('worker.js', 'utf8')
        hash.update(worker)
        writeFileSync(
          'dist/sw.js',
          worker
            .replace('BUILD_ID', hash.digest('hex'))
            .replace('ASSET_LIST', JSON.stringify(paths.map((p) => p.slice(5)))),
        )
      },
    },
  ],
})
