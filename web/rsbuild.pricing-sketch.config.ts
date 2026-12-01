import { defineConfig } from '@rsbuild/core'
import { pluginTailwindcss } from '@rsbuild/plugin-tailwindcss'

export default defineConfig({
  plugins: [pluginTailwindcss({ optimize: true })],
  source: { entry: { index: './src/previews/pricing-sketch/index.ts' } },
  output: { distPath: { root: 'dist/pricing-sketch' }, assetPrefix: './' },
})
