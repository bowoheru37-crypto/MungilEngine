import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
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
