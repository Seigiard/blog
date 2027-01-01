import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parse, stringify } from 'yaml';

const [snapshot, output] = process.argv.slice(2);
if (!snapshot || !output) throw Error('Expected blog-content directory and new output directory');
const read = file => readFileSync(join(snapshot, file), 'utf8');
const manifest = JSON.parse(read('manifest.json'));
const oldLinks = new Map([
  ['sgs-gt-i9001-miui', '96817434896'],
  ['yeoman-angularjs-generator', '96817996226'],
  ['nginx-dlya-egei', '84842732321'],
  ['miui-5-samsung-gt-i9001-galaxy-s-plus', '84842746436'],
  ['yo-angularjs-produces-TypeError', '96818387221']
]);

function writePage(path, metadata, body) {
  writeFileSync(path, '---\n' + stringify(metadata) + '---\n' + body);
}

function prepare(root) {
  for (const part of ['hugo.toml', 'layouts', 'assets', 'static']) {
    cpSync(join('site', part), join(root, part), { recursive: true });
  }
  cpSync(join(snapshot, 'assets'), join(root, 'static/assets'), { recursive: true });
  const dir = join(root, 'content');
  for (const section of ['posts', 'archive', 'pages']) {
    mkdirSync(join(dir, section), { recursive: true });
    for (const slug of manifest[section] ?? []) {
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) ||
          ['archive', 'assets', 'posts', 'pages', 'page', 'fonts', 'js'].includes(slug)) {
        throw Error('Invalid or reserved slug: ' + slug);
      }
      const [, header, body] = read(section + '/' + slug + '.md')
        .match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
      const meta = parse(header);
      if (section !== 'archive') meta.url = '/' + slug + '/';
      if (section === 'posts') {
        meta.weight = -(Number(meta.date.replaceAll('-', '')) * 100 + (meta.sequence ?? 0));
      }
      if (section === 'pages') {
        meta.build = { list: 'never' };
        meta.hidePagination = true;
      }
      const text = body.replace(/\]\(\/all\/([^)]+)\)/g, (original, key) =>
        oldLinks.has(key) ? '](/archive/' + oldLinks.get(key) + '/)' : original)
        .replace('[/@sync/](/@sync/)', '`/@sync/`');
      writePage(join(dir, section, slug + '.md'), meta, text);
    }
  }
  writePage(join(dir, 'posts/_index.md'), { title: 'Записи' }, '');
  writePage(join(dir, 'pages/_index.md'), { build: { list: 'never', render: 'never' } }, '');
  for (const [key, section, fallback] of [['home', '', 'Блог'], ['archive', 'archive', 'Архив']]) {
    const { title = fallback, description, body = '' } = manifest.indexes?.[key] ?? {};
    writePage(join(dir, section, '_index.md'), { title, description }, body);
  }
}

mkdirSync(output);
const root = mkdtempSync(join(tmpdir(), 'blog-hugo-'));
try {
  prepare(root);
  execFileSync('hugo', ['--source', root, '--themesDir', resolve('site/themes'),
    '--destination', resolve(output), '--environment', 'production'], { stdio: 'inherit' });
} finally {
  rmSync(root, { recursive: true, force: true });
}
