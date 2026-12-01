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
      index: './src/previews/homepage-sketch/main.tsx',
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
      '../草图/nez-api-homepage-react-preview.html'
    ),
  },
  server: {
    host: '127.0.0.1',
    port: 5174,
    strictPort: true,
  },
  output: {
    distPath: {
      root: 'dist/homepage-sketch',
    },
  },
})
