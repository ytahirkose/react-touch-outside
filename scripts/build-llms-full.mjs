// Generates llms-full.txt: llms.txt + docs/GUIDE.md + the public TypeScript declarations.
// Runs after `tsup` (see the "build" script) so the declarations always match the published API.
import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('..', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');

const [pkg, llms, guide, dts] = await Promise.all([
  read('package.json').then(JSON.parse),
  read('llms.txt'),
  read('docs/GUIDE.md'),
  read('dist/index.d.ts')
]);

const declarations = dts.replace(/^\/\/# sourceMappingURL=.*$/m, '').trim();

const output = `${llms.trim()}

---

# Full guide (docs/GUIDE.md, v${pkg.version})

${guide.trim()}

---

# Public TypeScript declarations (dist/index.d.ts, v${pkg.version})

\`\`\`ts
${declarations}
\`\`\`
`;

await writeFile(new URL('llms-full.txt', root), output, 'utf8');
console.log(`llms-full.txt written (${output.length} chars)`);
