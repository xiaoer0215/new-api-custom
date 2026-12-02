import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { defineConfig } from '@rsbuild/core'
import { pluginReact } from '@rsbuild/plugin-react'
import { pluginTailwindcss } from '@rsbuild/plugin-tailwindcss'

const projectRoot = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  plugins: [pluginReact(), pluginTailwindcss()],
  source: {
    entry: { index: './src/previews/custom-update-preview.tsx' },
  },
  resolve: {
    alias: { '@': path.resolve(projectRoot, './src') },
  },
  html: {
    template: path.resolve(projectRoot, '../草图/custom-update-preview.html'),
  },
  server: { publicDir: false },
  output: {
    assetPrefix: './',
    cleanDistPath: false,
    inlineScripts: true,
    inlineStyles: true,
    distPath: { root: '../草图/custom-update-v1' },
  },
})
