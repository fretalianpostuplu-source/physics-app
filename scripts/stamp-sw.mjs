import fs from 'node:fs';

const swPath = 'dist/sw.js';
if (!fs.existsSync(swPath)) {
  throw new Error('dist/sw.js не найден после сборки');
}

const sha = (process.env.GITHUB_SHA || 'local').slice(0, 8);
const version = `${sha}-${Date.now()}`;
const source = fs.readFileSync(swPath, 'utf8');
if (!source.includes('__SW_VERSION__')) {
  throw new Error('Плейсхолдер __SW_VERSION__ не найден в dist/sw.js');
}

fs.writeFileSync(swPath, source.replaceAll('__SW_VERSION__', version), 'utf8');
console.log('Stamped dist/sw.js:', version);
