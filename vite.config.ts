import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Enables opening dist/index.html directly via file:// without CORS errors:
 * - Removes type="module" and crossorigin from built script/link tags
 * - Moves the classic IIFE bundle script to defer so #root is ready before execution
 */
function fileProtocolCompatPlugin(): Plugin {
  return {
    name: 'file-protocol-compat',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml(html) {
      return html
        .replace(
          /<script\s+type="module"\s+crossorigin\s+src="([^"]+)"><\/script>/g,
          '<script defer src="$1"></script>',
        )
        .replace(/<link\s+rel="stylesheet"\s+crossorigin\s+/g, '<link rel="stylesheet" ');
    },
  };
}

/**
 * Two build targets:
 * - `vite build` (default, `npm run build`): single IIFE bundle that can be opened
 *   directly from dist/index.html via file://. Dynamic imports are inlined, so
 *   React.lazy views are bundled in but there is no code splitting.
 * - `vite build --mode web` (`npm run build:web`, used for GitHub Pages): standard
 *   ESM output with code splitting, so lazy-loaded topology result views and the
 *   magnetics workbench are fetched on demand and vendor chunks cache separately.
 */
export default defineConfig(({ mode }) => {
  const isWebBuild = mode === 'web';

  return {
    base: './',
    plugins: isWebBuild ? [react()] : [react(), fileProtocolCompatPlugin()],
    worker: {
      format: 'iife',
    },
    build: isWebBuild
      ? {
          rollupOptions: {
            output: {
              manualChunks: {
                react: ['react', 'react-dom'],
                echarts: ['echarts/core', 'echarts/charts', 'echarts/components'],
              },
            },
          },
        }
      : {
          cssCodeSplit: false,
          rollupOptions: {
            output: {
              format: 'iife',
              inlineDynamicImports: true,
            },
          },
        },
  };
});
