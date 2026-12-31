import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';

const [snapshot, output] = process.argv.slice(2);
if (!snapshot || !output) throw Error('Expected blog-content directory and new output directory');
const read = file => readFileSync(file, 'utf8');
const escape = Bun.escapeHTML;
const origin = 'https://blog.seigiard.com';
const manifest = JSON.parse(read(join(snapshot, 'manifest.json')));
mkdirSync(output);

function copyImages(source, target) {
  mkdirSync(join(output, target), { recursive: true });
  for (const file of readdirSync(source)) {
    if (!/\.(png|jpe?g|gif|webp|avif)$/i.test(file)) throw Error('Unexpected image type');
    copyFileSync(join(source, file), join(output, target, file));
  }
}

copyImages(join(snapshot, 'assets'), 'assets');

function page(route, title, content, description) {
  const dir = join(output, route);
  mkdirSync(dir, { recursive: true });
  const root = route ? '../'.repeat(route.split('/').length) : './';
  writeFileSync(join(dir, 'index.html'), `<!doctype html>
<html lang="ru"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' https: http:; style-src 'self'; base-uri 'none'; form-action 'none'">
${description ? `<meta name="description" content="${escape(description)}">` : ''}
<title>${escape(title)} · Андрей Борисенко</title>
<link rel="stylesheet" href="${root}blog.css">
<link rel="alternate" type="application/rss+xml" title="Блог" href="${root}rss.xml">
</head><body>
<header><a href="${root}index.html">Андрей Борисенко</a>
<nav><a href="${root}archive/index.html">Архив</a><a href="${root}rss.xml">RSS</a></nav></header>
<main>${content}</main>
</body></html>\n`);
}

copyFileSync('scripts/blog.css', join(output, 'blog.css'));

function article(title, text, byline) {
  const body = text.replace(/^# ([^\n]*)\n?/, (match, heading) =>
    heading.trim() === title ? '' : match);
  return `<article>${byline}<h1>${escape(title)}</h1>${Bun.markdown.html(body)}</article>`;
}

const feed = [];
for (const section of ['posts', 'pages']) {
  for (const slug of manifest[section]) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || ['archive', 'assets'].includes(slug)) {
      throw Error('Invalid or reserved slug: ' + slug);
    }
    const source = read(join(snapshot, section, slug + '.md'));
    const [, header, body] = source.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
    const meta = parse(header);
    const topics = (meta.topics ?? []).map(escape).join(' · ');
    const date = meta.date ? escape(String(meta.date)) : '';
    const info = [date, topics].filter(Boolean).join(' / ');
    const html = article(meta.title, body, `<small>${info}</small>`);
    page(slug, meta.title, html.replaceAll('src="/assets/', 'src="../assets/'));
    if (section === 'posts') feed.push({ ...meta, slug });
  }
}
feed.sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')) || a.slug.localeCompare(b.slug));

function indexPage(route, key, fallback, listing) {
  const { title = fallback, description, body = '' } = manifest.indexes?.[key] ?? {};
  const images = route ? 'src="../assets/' : 'src="./assets/';
  const intro = Bun.markdown.html(body).replaceAll('src="/assets/', images);
  page(route, title, `<h1>${escape(title)}</h1>${intro}${listing}`, description);
}

indexPage('', 'home', 'Блог', feed.map(post => `
<section><small>${escape((post.topics ?? []).join(' · '))}</small>
<h2><a href="./${post.slug}/index.html">${escape(post.title)}</a></h2>
<p>${escape(post.description ?? '')}</p></section>`).join(''));

writeFileSync(join(output, 'rss.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>Андрей Борисенко</title>
<link>${origin}/</link><description>Блог Андрея Борисенко</description>
${feed.map(post => `<item><title>${escape(post.title)}</title>
<link>${origin}/${post.slug}/</link><guid>${origin}/${post.slug}/</guid>
<description>${escape(post.description ?? post.title)}</description></item>`).join('\n')}
</channel></rss>\n`);

const oldLinks = new Map([
  ['sgs-gt-i9001-miui', '96817434896'],
  ['yeoman-angularjs-generator', '96817996226'],
  ['nginx-dlya-egei', '84842732321'],
  ['miui-5-samsung-gt-i9001-galaxy-s-plus', '84842746436'],
  ['yo-angularjs-produces-TypeError', '96818387221']
]);

const entries = [];
for (const id of manifest.archive ?? []) {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) throw Error('Invalid archive slug');
  const source = read(join(snapshot, 'archive', id + '.md'));
  const [, header, text] = source.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  const { title, date: iso, time = '00:00', topics = [] } = parse(header);
  const date = new Date(iso + 'T' + time + 'Z');
  const year = iso.slice(0, 4);
  const label = date.toLocaleDateString('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'long' });
  const tags = topics.map(escape);
  const info = `<small><a href="../index.html#y${year}">Архив</a> / <time datetime="${iso}">${label} ${year}</time> ${tags.join(' · ')}</small>`;
  const html = article(title, text, info)
    .replaceAll('src="/assets/', 'src="../../assets/')
    .replace(/href="\/all\/([^"]+)"/g, (original, key) =>
      oldLinks.has(key) ? `href="../${oldLinks.get(key)}/index.html"` : original)
    .replace('<a href="/@sync/">/@sync/</a>', '<code>/@sync/</code>');
  page('archive/' + id, title, html);
  entries.push({ id, title, date, label, year });
}

entries.sort((a, b) => b.date - a.date || a.id.localeCompare(b.id));
const years = [...new Set(entries.map(entry => entry.year))];
indexPage('archive', 'archive', 'Архив', `
<p>Записей в архиве — ${entries.length}</p>
<nav>${years.map(y => `<a href="#y${y}">${y}</a>`).join(' ')}</nav>
${years.map(year => `<section id="y${year}"><h2>${year}</h2>
${entries.filter(e => e.year === year).map(e => `<div class="entry"><time>${e.label}</time>
<a href="./${e.id}/index.html">${escape(e.title)}</a></div>`).join('')}</section>`).join('')}`);
console.log(`Built ${feed.length} posts, ${manifest.pages.length} pages and ${entries.length} archived entries`);
