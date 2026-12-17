import { defineConfig } from 'vite';
export default defineConfig({ define: { 'process.env.NODE_ENV': JSON.stringify('production') }, build: { outDir: 'dist-single-spa',
  lib: { entry: 'src/main.single-spa.tsx', formats: ['es'], fileName: () => 'react.js', cssFileName: 'react' }
} });
