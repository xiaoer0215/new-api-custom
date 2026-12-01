import path from 'node:path'

import { defineConfig } from '@rsbuild/core'
import { pluginReact } from '@rsbuild/plugin-react'
import { pluginTailwindcss } from '@rsbuild/plugin-tailwindcss'

const portal = process.env.DOCS_SKETCH_VERSION === '2'

export default defineConfig({
  plugins: [pluginReact(), pluginTailwindcss()],
  source: {
    entry: {
      index: portal
        ? './src/previews/docs-portal/main.tsx'
        : './src/previews/api-docs/main.tsx',
    },
  },
  resolve: { alias: { '@': path.resolve('src') } },
  html: {
    inject: 'body',
    title: '开发者文档 · API 接入指南',
    htmlPluginOptions: { htmlAttributes: { lang: 'zh-CN' } },
  },
  output: {
    distPath: { root: portal ? '../草图/api-docs-v2' : '../草图/api-docs-v1' },
    inlineScripts: true,
    inlineStyles: true,
  },
})
