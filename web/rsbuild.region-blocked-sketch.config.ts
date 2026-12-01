import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { defineConfig } from '@rsbuild/core'
import { pluginReact } from '@rsbuild/plugin-react'
import { pluginTailwindcss } from '@rsbuild/plugin-tailwindcss'

const projectRoot = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  plugins: [pluginReact(), pluginTailwindcss({ optimize: false })],
  source: {
    entry: {
      index: './src/previews/region-blocked-sketch/main.tsx',
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(projectRoot, './src'),
    },
  },
  html: {
    template: path.resolve(
      projectRoot,
      '../草图/region-blocked-react-preview.html'
    ),
  },
  server: {
    publicDir: false,
    host: '127.0.0.1',
    port: 5175,
    strictPort: true,
  },
  output: {
    assetPrefix: './',
    distPath: {
      root: '../草图/region-blocked-v9',
    },
  },
})
