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
      let content = await readFile(file, 'utf8');
      // The minify + treeshake passes can each append a sourceMappingURL comment: keep exactly one.
      const mapComment = content.match(/\/\/# sourceMappingURL=[^\s]+/)?.[0];
      if (mapComment) {
        const stripped = content.replace(/\n?\/\/# sourceMappingURL=[^\s]+/g, '').replace(/\s+$/, '');
        const deduped = `${stripped}\n${mapComment}\n`;
        if (deduped !== content) {
          content = deduped;
          await writeFile(file, content, 'utf8');
        }
      }
      if (!content.startsWith('"use client"')) {
        await writeFile(file, `"use client";
${content}`, 'utf8');
        // Keep the source map aligned: the banner adds one generated line, so shift every mapping
        // down by one line (a leading ';' in "mappings" is an empty first line).
        const mapFile = `${file}.map`;
        try {
          const map = JSON.parse(await readFile(mapFile, 'utf8'));
          map.mappings = `;${map.mappings}`;
          await writeFile(mapFile, JSON.stringify(map), 'utf8');
        } catch {
          // No source map emitted: nothing to shift.
        }
      }
    }
  }
});
