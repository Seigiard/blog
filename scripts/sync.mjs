import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { basename, extname, join, relative, resolve } from 'node:path';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { parse, stringify } from 'yaml';

const [vault, output, cli] = process.argv.slice(2);
if (!vault || !output || !cli) throw Error('Expected vault, new output directory and Note Schema CLI');
const root = resolve(vault);

function* files(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') && !entry.name.startsWith('. ')) continue;
    const file = join(dir, entry.name);
    if (entry.isDirectory()) yield* files(file);
    if (entry.isFile()) yield relative(root, file);
  }
}

const indexes = new Map([
  ['Blog/index.md', 'home'],
  ['Blog/Archive/index.md', 'archive']
]);
const selected = [];
const images = new Map();
for (const path of files(root)) {
  if (/\.(png|jpe?g|gif|webp|avif)$/i.test(path)) {
    const name = basename(path);
    images.set(name, [...(images.get(name) ?? []), path]);
  }
  if (!path.endsWith('.md')) continue;
  const text = readFileSync(join(root, path), 'utf8').replace(/^\uFEFF/, '');
  const header = /^---[ \t]*\r?\n([\s\S]*?)^---[ \t]*\r?$(?:\n)?/m.exec(text);
  if (!header || header.index !== 0) continue;
  const index = indexes.get(path);
  let meta;
  try {
    meta = parse(header[1], { maxAliasCount: 0 });
  } catch {
    if (index || /\bpublish\b/.test(header[1])) throw Error('Unreadable publication metadata');
    continue;
  }
  if (index) {
    if (meta?.publish === false) continue;
    if (!meta || typeof meta !== 'object' || Array.isArray(meta) ||
        (meta.title != null && typeof meta.title !== 'string') ||
        (meta.description !== undefined && typeof meta.description !== 'string') ||
        (Object.hasOwn(meta, 'publish') && meta.publish !== true)) {
      throw Error('Invalid index metadata in ' + path);
    }
    selected.push({ path, index, meta, body: text.slice(header[0].length) });
    continue;
  }
  if (!Object.hasOwn(meta ?? {}, 'publish') || meta.publish === false) continue;
  if (meta.publish !== true) throw Error('publish must be boolean');
  selected.push({ path, meta, body: text.slice(header[0].length) });
}

if (selected.length) {
  const validation = spawnSync(process.execPath, [
    cli, '--vault', root, '--format', 'json', '--',
    ...selected.map(note => note.path)
  ], { encoding: 'utf8' });
  if (validation.status !== 0) throw Error('Note Schema failed. Check publication properties in Obsidian.');
}

const slugs = new Set();
const manifest = { posts: [], pages: [] };
mkdirSync(output);
for (const section of ['posts', 'pages', 'archive', 'assets']) mkdirSync(join(output, section));

function image(source, ref) {
  const candidates = images.get(basename(ref)) ?? [];
  const local = relative(root, resolve(root, source, '..', ref));
  const path = candidates.find(p => p === local) ?? candidates.find(p => p === ref)
    ?? (candidates.length === 1 && ref === basename(ref) ? candidates[0] : undefined);
  if (!path) throw Error('Missing, ambiguous or unsupported embedded file');
  const bytes = readFileSync(join(root, path));
  const name = createHash('sha256').update(bytes).digest('hex') + extname(path).toLowerCase();
  writeFileSync(join(output, 'assets', name), bytes);
  return '/assets/' + name;
}

function renderImages(path, body) {
  return body
    .replace(/!\[([^\]]*)\]\(([^\s)]+)\)/g, (original, alt, ref) =>
      /^(https?:|\/\/|data:)/i.test(ref) ? original :
        '![' + alt + '](' + image(path, decodeURIComponent(ref)) + ')')
    .replace(/!\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, (_, ref, size) => {
      const src = image(path, ref);
      const dimensions = size?.trim().match(/^([1-9]\d*)(?:x([1-9]\d*))?$/);
      if (!dimensions) return '![](' + src + ')';
      const [, width, height] = dimensions;
      const heightAttr = height ? ` height="${height}"` : '';
      return `<img src="${src}" alt="" width="${width}"${heightAttr}>`;
    });
}

// Filename Heading Sync 1.12.0 keeps punctuation in H1 that it drops from filenames.
function matchesFilename(heading, filename) {
  const clean = value => value.replace(/[\\/:|#^[\]]/g, '').trim();
  const full = clean(heading);
  if (full === clean(filename)) return true;
  if (!filename.endsWith('…')) return false;
  const stem = clean(filename.slice(0, -1));
  return stem.length > 0 && full.length > stem.length && full.startsWith(stem);
}

function withoutTitle(body, title, filename) {
  const lines = body.split('\n');
  let fence;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trimEnd();
    if (fence) {
      if (fence.test(line)) fence = undefined;
      continue;
    }
    const marker = /^ {0,3}(\x60{3,}|~{3,})/.exec(line)?.[1];
    if (marker) {
      fence = new RegExp('^ {0,3}' + marker[0] + '{' + marker.length + ',}$');
      continue;
    }
    const prefix = line.startsWith('# ');
    if (!prefix && (!line || !/^=+$/.test(lines[i + 1]?.trim()))) continue;
    const heading = (prefix ? line.slice(2) : line).trim();
    if (heading === title || matchesFilename(heading, filename)) {
      lines.splice(i, prefix ? 1 : 2);
      return lines.join('\n');
    }
    break;
  }
  return body;
}

for (const { path, index, meta, body } of selected) {
  const filename = basename(path, '.md');
  const title = meta.title?.trim() || filename;
  const markdown = renderImages(path, withoutTitle(body, title, filename));
  if (index) {
    manifest.indexes ??= {};
    manifest.indexes[index] = {
      title, description: meta.description, body: markdown
    };
    continue;
  }
  const { slug } = meta;
  if (typeof slug !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) throw Error('Invalid slug');
  if (slugs.has(slug)) throw Error('Duplicate publication slug');
  slugs.add(slug);
  const section = path.startsWith('Blog/Archive/') ? 'archive'
    : path.startsWith('Blog/') ? 'posts' : 'pages';
  if (section === 'archive') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(meta.date)) throw Error('Archive entries need a date');
    manifest.archive ??= [];
  }
  const fields = { slug, title };
  for (const key of ['date', 'description', 'topics', 'lang']) {
    if (Object.hasOwn(meta, key)) fields[key] = meta[key];
  }
  if (section === 'archive' && meta.time) fields.time = meta.time;
  writeFileSync(join(output, section, slug + '.md'), '---\n' + stringify(fields) + '---\n' + markdown);
  manifest[section].push(slug);
}
writeFileSync(join(output, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log('Posts: %d, standalone pages: %d', manifest.posts.length, manifest.pages.length);
