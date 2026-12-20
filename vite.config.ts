import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      { find: /^fs$/, replacement: path.resolve(ROOT_DIR, 'src/engine/wasm/browserFsStub.ts') },
      { find: /^react$/, replacement: path.resolve(ROOT_DIR, 'node_modules/react/index.js') },
      { find: /^react\/jsx-runtime$/, replacement: path.resolve(ROOT_DIR, 'node_modules/react/jsx-runtime.js') },
      { find: /^react\/jsx-dev-runtime$/, replacement: path.resolve(ROOT_DIR, 'node_modules/react/jsx-dev-runtime.js') },
      { find: /^react-dom$/, replacement: path.resolve(ROOT_DIR, 'node_modules/react-dom/index.js') },
      { find: /^react-dom\/client$/, replacement: path.resolve(ROOT_DIR, 'node_modules/react-dom/client.js') },
    ],
    dedupe: [
      'react',
      'react-dom',
      'react/jsx-runtime',
      'react/jsx-dev-runtime',
      'three',
    ],
  },
  optimizeDeps: {
    entries: [
      'index.html',
      'src/main.tsx',
      'src/App.tsx',
      'src/components/*.tsx',
      'src/engine/**/*.ts',
      'src/game/**/*.ts',
      'src/workers/**/*.ts',
    ],
    include: [
      'react',
      'react-dom',
      'react-dom/client',
      'react/jsx-runtime',
      'react/jsx-dev-runtime',
      'lucide-react',
      'three',
      'three/examples/jsm/controls/OrbitControls.js',
      'three/examples/jsm/environments/RoomEnvironment.js',
      'three/examples/jsm/exporters/GLTFExporter.js',
      'three/examples/jsm/loaders/GLTFLoader.js',
      'three/examples/jsm/objects/MarchingCubes.js',
      'three/examples/jsm/postprocessing/EffectComposer.js',
      'three/examples/jsm/postprocessing/OutputPass.js',
      'three/examples/jsm/postprocessing/RenderPass.js',
      'three/examples/jsm/postprocessing/UnrealBloomPass.js',
      'three/examples/jsm/utils/BufferGeometryUtils.js',
      'three/examples/jsm/utils/SkeletonUtils.js',
      '@google/genai',
      'firebase/app',
      'firebase/auth',
      'firebase/firestore',
      'wabt',
    ],
    holdUntilCrawlEnd: true,
  },
  server: {
    port: 3000,
    hmr: false,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 720,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          const normalized = id.replaceAll('\\', '/');
          if (normalized.includes('/node_modules/three/')) return 'three-vendor';
          if (normalized.includes('/node_modules/@google/genai/')) return 'genai-vendor';
          if (normalized.includes('/node_modules/wabt/')) return 'wasm-tools';
          if (normalized.includes('/node_modules/firebase/') || normalized.includes('/node_modules/@firebase/')) {
            return 'firebase-vendor';
          }
          if (normalized.includes('/node_modules/lucide-react/') || normalized.includes('/node_modules/motion/')) {
            return 'ui-vendor';
          }
          if (
            normalized.includes('/node_modules/react/') ||
            normalized.includes('/node_modules/react-dom/') ||
            normalized.includes('/node_modules/scheduler/')
          ) {
            return 'react-vendor';
          }
          return undefined;
        },
      },
    },
  },
});
