import { compileFromFile } from 'json-schema-to-typescript';
import { glob } from 'glob';
import { mkdir, writeFile } from 'fs/promises';
import path from 'path';

const SCHEMA_DIR = path.resolve(__dirname);
const OUTPUT_DIR = path.resolve(__dirname, 'generated');

async function generateTypes() {
  await mkdir(OUTPUT_DIR, { recursive: true });

  const schemaFiles = await glob('*.schema.json', {
    cwd: SCHEMA_DIR,
    absolute: true
  });

  for (const schemaPath of schemaFiles) {
    const baseName = path.basename(schemaPath).replace('.schema.json', '');
    const outputPath = path.join(OUTPUT_DIR, `${baseName}.ts`);

    const ts = await compileFromFile(schemaPath, {
      bannerComment:
        '/* AUTO-GENERATED FILE — DO NOT EDIT DIRECTLY */',
      style: {
        singleQuote: true,
        semi: true
      },
      strictIndexSignatures: true,
      additionalProperties: false
    });

    await writeFile(outputPath, ts);
    console.log(`✔ Generated ${baseName}.ts`);
  }
}

generateTypes().catch(err => {
  console.error('Type generation failed:', err);
  process.exit(1);
});
