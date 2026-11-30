import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mindcareDir = path.resolve(__dirname, '..');
const rootDir = path.resolve(mindcareDir, '..');
const outDir = path.join(rootDir, '_site');

const ROOT_HTML_FILES = [
  'index.html',
  'login.html',
  'post.html',
  'scanner.html',
  'sign.html',
  'student.html',
  'view_noti.html'
];

const ROOT_STATIC_DIRS = ['admin', 'assets', 'home', 'mobile', 'zone'];

async function exists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  await fs.rm(outDir, { recursive: true, force: true });
  await fs.mkdir(outDir, { recursive: true });

  for (const file of ROOT_HTML_FILES) {
    const src = path.join(rootDir, file);
    if (await exists(src)) {
      await fs.copyFile(src, path.join(outDir, file));
    }
  }

  for (const dir of ROOT_STATIC_DIRS) {
    const src = path.join(rootDir, dir);
    if (await exists(src)) {
      await fs.cp(src, path.join(outDir, dir), { recursive: true });
    }
  }

  const mindcareDist = path.join(mindcareDir, 'dist');
  if (!(await exists(path.join(mindcareDist, 'index.html')))) {
    throw new Error('Missing mindcare/dist/index.html. Run mindcare build first.');
  }

  await fs.cp(mindcareDist, path.join(outDir, 'mindcare'), { recursive: true });
  console.log('Assembled Netlify publish directory at _site/ with built _site/mindcare/');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
