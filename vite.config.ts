/// <reference types="vitest/config" />
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const repoRoot = path.dirname(fileURLToPath(import.meta.url))
/** One Three build for core + addons so WebGPU renderer and OBJ loaders share classes. */
const threeEntry = path.resolve(repoRoot, 'node_modules/three/build/three.webgpu.js')
import { VitePluginRadar } from 'vite-plugin-radar'
import htmlConfig from 'vite-plugin-html-config'

const seo = {
  title: 'Allmatter - 3D Material authoring tool powered by Rete.js',
  description: [
    'Experience the power of Rete.js framework with Allmatter - 3D material authoring tool that serves as a remarkable showcase. ',
    'Discover the possibilities of Rete.js as you explore the intuitive interface'
  ].join(''),
  image: 'https://allmatter.retejs.org/preview.png'
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePluginRadar({
      analytics: {
        id: 'G-7K36W8CTJ9',
      },
    }),
    htmlConfig({
      metas: [
        { name: 'twitter:card', content: 'summary_large_image' },
        { name: 'twitter:creator', content: '@rete_js' },
        { name: 'twitter:site', content: '@rete_js' },
        { name: 'twitter:image', content: seo.image },
        { name: 'twitter:title', content: seo.title },
        { name: 'twitter:description', content: seo.description },
        { property: 'og:type', content: 'website' },
        { property: 'og:image', content: seo.image },
        { property: 'og:title', content: seo.title },
        { property: 'og:description', content: seo.description },
        { name: 'title', content: seo.title },
        { name: 'description', content: seo.description },
        { name: 'keywords', content: '3D, Material, tool, Rete.js' },
      ]
    })
  ],
  resolve: {
    dedupe: ['three'],
    alias: {
      vue: 'vue/dist/vue.esm.js',
      'three/webgpu': threeEntry
    }
  },
  optimizeDeps: {
    include: ['three', 'three/webgpu'],
    exclude: ['texturity.js', 'texturity.js/webgpu']
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('/three/')) return 'vendor-three';
          if (id.includes('/antd/') || id.includes('/@ant-design/') || id.includes('/rc-')) {
            return 'vendor-antd';
          }
          if (id.includes('/rete')) return 'vendor-rete';
          return undefined;
        }
      }
    }
  },
  test: {
    environment: 'happy-dom',
    include: ['tests/unit/**/*.test.ts'],
    setupFiles: ['tests/unit/setup.ts'],
    typecheck: { tsconfig: 'tsconfig.vitest.json' }
  }
})
