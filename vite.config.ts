import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));
const BROWSER_FS_STUB = path.resolve(ROOT_DIR, 'src/engine/wasm/browserFsStub.ts');
const WABT_MODULE_RE = /(?:^|[\\/])node_modules[\\/]+wabt[\\/]/;

function wabtBrowserFsStubPlugin() {
  return {
    name: 'mungil-wabt-browser-fs-stub',
    // Run before CommonJS conversion and browser externalization of WABT's Node-only branch.
    enforce: 'pre' as const,
    resolveId(source: string, importer?: string) {
      if ((source === 'fs' || source === 'node:fs') && importer && WABT_MODULE_RE.test(importer)) {
        return BROWSER_FS_STUB;
      }
      return null;
    },
    transform(code: string, id: string) {
      if (!WABT_MODULE_RE.test(id)) return null;
      // WABT is Emscripten output: it contains require("fs") inside its Node branch.
      // Bind that branch to the existing fail-closed browser shim before CommonJS conversion.
      const transformed = code.replace(/\brequire\((['"])fs\1\)/g, 'wabtBrowserFs');
      if (transformed === code) return null;
      return {
        code: 'import * as wabtBrowserFs from ' + JSON.stringify(BROWSER_FS_STUB) + ';' + String.fromCharCode(10) + transformed,
        map: null,
      };
    },
  };
}

function resolveDevAllowedHosts(): string[] {
  const hosts = new Set<string>(['localhost', '127.0.0.1']);
  const rawAllowed = process.env.NG_ALLOWED_HOSTS?.trim();
  if (rawAllowed) {
    for (const entry of rawAllowed.split(',')) {
      const host = entry.trim().toLowerCase();
      if (host && host !== '*' && !host.includes('/')) {
        hosts.add(host);
      }
    }
  }
  const rawAppUrl = process.env.APP_URL?.trim();
  if (rawAppUrl) {
    try {
      const parsed = new URL(rawAppUrl);
      if (parsed.hostname) {
        hosts.add(parsed.hostname.toLowerCase());
      }
    } catch {
      // Ignore malformed APP_URL values; do not widen allowedHosts.
    }
  }
  return Array.from(hosts);
}

const DEV_ALLOWED_HOSTS = resolveDevAllowedHosts();

export default defineConfig({
  plugins: [wabtBrowserFsStubPlugin(), react(), tailwindcss()],
  worker: {
    // Vite worker builds use their own plugin pipeline; create a fresh instance
    // so WABT's CommonJS Node-only fs branch is handled in the actual worker bundle.
    plugins: () => [wabtBrowserFsStubPlugin()],
  },
  resolve: {
    alias: [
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
    allowedHosts: DEV_ALLOWED_HOSTS,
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
          // Keep one Three.js core identity, but load optional examples only
          // when the consuming feature is opened. Addons import this same core.
          if (normalized.includes('/node_modules/three/examples/jsm/controls/')) return 'three-controls';
          if (normalized.includes('/node_modules/three/examples/jsm/loaders/')) return 'three-loaders';
          if (normalized.includes('/node_modules/three/examples/jsm/exporters/')) return 'three-exporters';
          if (normalized.includes('/node_modules/three/examples/jsm/postprocessing/')) return 'three-postprocessing';
          if (normalized.includes('/node_modules/three/examples/jsm/')) return 'three-extras';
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
