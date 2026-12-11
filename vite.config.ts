import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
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
      'three/examples/jsm/loaders/GLTFLoader.js',
      'three/examples/jsm/objects/MarchingCubes.js',
      'three/examples/jsm/postprocessing/EffectComposer.js',
      'three/examples/jsm/postprocessing/OutputPass.js',
      'three/examples/jsm/postprocessing/RenderPass.js',
      'three/examples/jsm/postprocessing/UnrealBloomPass.js',
      'three/examples/jsm/utils/BufferGeometryUtils.js',
      'three/examples/jsm/utils/SkeletonUtils.js',
      '@google/genai',
      '@lmstudio/sdk',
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
          if (id.includes('/three/') || id.includes('\\three\\')) return 'three-vendor';
          if (id.includes('/@google/genai') || id.includes('\\@google\\genai')) return 'genai-vendor';
          if (id.includes('/wabt/') || id.includes('\\wabt\\')) return 'wasm-tools';
          if (id.includes('/firebase/') || id.includes('\\firebase\\') || id.includes('@firebase')) {
            return 'firebase-vendor';
          }
          if (id.includes('/lucide-react/') || id.includes('\\lucide-react\\') || id.includes('/motion/') || id.includes('\\motion\\')) {
            return 'ui-vendor';
          }
          if (id.includes('/react-dom/') || id.includes('\\react-dom\\') || id.includes('/react/') || id.includes('\\react\\')) {
            return 'react-vendor';
          }
          return undefined;
        },
      },
    },
  },
});
