import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['cjs', 'esm'],
  dts: true,
  sourcemap: true,
  clean: true,
  minify: true,
  splitting: false,
  treeshake: true,
  outExtension({ format }) {
    return {
      js: format === 'cjs' ? '.cjs' : '.js'
    };
  },
  external: ['react', 'react-dom', 'react/jsx-runtime', 'react-native'],
  esbuildOptions(options) {
    options.banner = {
      js: '"use client";'
    };
  }
});
