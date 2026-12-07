import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { coverCSV } from '../public/cover-study-data.js';

const root = new URL('../', import.meta.url);
const source = name => readFile(new URL(name, root), 'utf8');
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('public/cover-study.js', root))],
  bundle: true, write: false, format: 'iife', target: 'es2021', charset: 'utf8', legalComments: 'none',
});
const script = outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = await source('public/cover-study.css');
const offline = (await source('public/cover-study.html'))
  .replace('<link rel="stylesheet" href="./cover-study.css">', () => '<style>' + css + '</style>')
  .replace(/^ *<script defer src="\.\/cover-study-entry\.js"><\/script>\r?\n/m, '')
  .replace('<a class="project" href="/#graph">返回知识图谱 ↗</a>', '<a class="project" href="./球形图谱演示.html">模拟图谱 ↗</a>')
  .replace('</body>', () => '<script>' + script + '</script>\n</body>');
await mkdir(new URL('examples/', root), {recursive: true});
await writeFile(new URL('examples/long-march-covers.csv', root), coverCSV());
await writeFile(new URL('长征图书封面比较.html', root), offline);
