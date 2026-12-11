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
  async onSuccess() {
    // Rollup tree-shaking drops esbuild's "use client" banner, so prepend it after the build.
    const { readFile, writeFile } = await import('node:fs/promises');
    for (const file of ['dist/index.js', 'dist/index.cjs']) {
      const content = await readFile(file, 'utf8');
      if (!content.startsWith('"use client"')) {
        await writeFile(file, `"use client";
${content}`, 'utf8');
      }
    }
  }
});
