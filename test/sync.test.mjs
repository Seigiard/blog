import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'sync-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const vault = join(dir, 'vault');
  mkdirSync(join(vault, 'Blog'), { recursive: true });
  const put = (path, value) => writeFileSync(join(vault, path), value);
  put('note-schema.json', JSON.stringify({ version: 1, rules: [{
    id: 'slug', name: 'Slug', schema: { required: ['slug'], properties: { slug: { not: { const: 'feed' } } } }
  }] }));
  const run = name => spawnSync(process.execPath, [
    'scripts/sync.mjs', vault, join(dir, name), process.env.NOTE_SCHEMA_CLI
  ], { encoding: 'utf8' });
  return { dir, put, run };
}

test('rebuild the snapshot using only selected notes, public properties and referenced images', t => {
  const { dir, put, run } = fixture(t);
  put('Blog/2026-12-31 post.md', '---\npublish: true\nslug: post\ninternal: private\n---\n![[photo.png]]');
  put('note.md', '---\npublish: true\nslug: note\n---\nHello');
  put('private.md', 'Personal');
  put('photo.png', 'image');
  put('other.png', 'unused');
  const first = run('first');
  assert.equal(first.status, 0, first.stderr);
  const output = join(dir, 'first');
  assert.deepEqual(JSON.parse(readFileSync(join(output, 'manifest.json'))), { posts: ['post'], pages: ['note'] });
  const post = readFileSync(join(output, 'posts/post.md'), 'utf8');
  assert.doesNotMatch(post, /private/);
  const assets = readdirSync(join(output, 'assets'));
  assert.equal(assets.length, 1);
  assert.ok(post.includes('/assets/' + assets[0]));
  assert.equal(readFileSync(join(output, 'assets', assets[0]), 'utf8'), 'image');
  put('Blog/2026-12-31 post.md', '---\npublish: false\n---\nDraft');
  const second = run('second');
  assert.equal(second.status, 0, second.stderr);
  assert.deepEqual(readdirSync(join(dir, 'second/posts')), []);
  assert.deepEqual(readdirSync(join(dir, 'second/assets')), []);
});

test('reject ambiguous slugs, invalid metadata and string flags', t => {
  const { put, run } = fixture(t);
  put('note.md', '---\npublish: true\nslug: post\n---\n');
  for (const [meta, error] of [
    ['publish: true\nslug: post', /Duplicate publication slug/],
    ['publish: true\nslug: feed', /Note Schema failed/],
    ['publish: "true"', /publish must be boolean/]
  ]) {
    put('Blog/2026-12-31 post.md', '---\n' + meta + '\n---\n');
    const result = run('bad');
    assert.equal(result.status, 1);
    assert.match(result.stderr, error);
  }
});

test('keep the dimensions of each Obsidian embed when reusing one image', t => {
  // #given
  const { dir, put, run } = fixture(t);
  put('photo.png', 'image');
  put('Blog/2026-12-31 post.md', [
    '---', 'publish: true', 'slug: post', '---',
    '![[photo.png|400]]', '![[photo.png|400x300]]', '![[photo.png]]'
  ].join('\n'));

  // #when
  const result = run('snapshot');

  // #then
  assert.equal(result.status, 0, result.stderr);
  const output = join(dir, 'snapshot');
  const src = '/assets/' + readdirSync(join(output, 'assets'))[0];
  const post = readFileSync(join(output, 'posts/post.md'), 'utf8');
  assert.deepEqual(post.split('---\n').at(-1).trim().split('\n'), [
    `<img src="${src}" alt="" width="400">`,
    `<img src="${src}" alt="" width="400" height="300">`,
    `![](${src})`
  ]);
});

test('keep published archive entries out of the blog feed and standalone pages', t => {
  // #given
  const { dir, put, run } = fixture(t);
  mkdirSync(join(dir, 'vault/Blog/Archive/2006'), { recursive: true });
  put('Blog/Archive/2006/photo.md', '---\npublish: true\nslug: photo\ndate: 2006-01-05\n---\nPhoto');

  // #when
  const result = run('snapshot');

  // #then
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'snapshot/manifest.json'))), {
    posts: [], pages: [], archive: ['photo']
  });
});

test('export only the two index introductions without adding feed entries', t => {
  // #given
  const { dir, put, run } = fixture(t);
  put('note-schema.json', JSON.stringify({ version: 1, rules: [{
    id: 'published-slug', name: 'Published notes need a permanent slug',
    selector: { required: ['publish'], properties: { publish: { const: true } } },
    schema: { required: ['slug'] }
  }] }));
  mkdirSync(join(dir, 'vault/Blog/Archive'));
  put('Blog/index.md', '---\ntitle: Notes\ndescription: About me\nprivate: hidden\n---\n# index\nHello');
  put('Blog/Archive/index.md', '---\ntitle: History\n---\nEarlier posts');
  put('index.md', '---\ntitle: Private\n---\nPersonal');

  // #when
  const result = run('snapshot');

  // #then
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'snapshot/manifest.json'))), {
    posts: [], pages: [],
    indexes: {
      home: { title: 'Notes', description: 'About me', body: 'Hello' },
      archive: { title: 'History', body: 'Earlier posts' }
    }
  });
});

test('remove only the first matching Obsidian heading from exported notes', t => {
  // #given
  const { dir, put, run } = fixture(t);
  put('Blog/2027-01-01 План на год.md', '---\npublish: true\nslug: plan\ntitle: "Цели: 2027"\n---\n# План: на год\nBody\n# План: на год');
  put('Short….md', '---\npublish: true\nslug: short\n---\n~~~md\n# Short…\n~~~\nShort heading\n===\nBody');
  put('Note.md', '---\npublish: true\nslug: note\n---\n# Different\n# Note');
  put('Other.md', '---\npublish: true\nslug: other\ntitle: "Title  "\n---\n\n# Title\nBody');

  // #when
  const result = run('snapshot');

  // #then
  assert.equal(result.status, 0, result.stderr);
  const read = name => readFileSync(join(dir, 'snapshot', name), 'utf8');
  assert.deepEqual([
    read('posts/plan.md'), read('pages/short.md'), read('pages/note.md'), read('pages/other.md')
  ], [
    '---\nslug: plan\ntitle: "Цели: 2027"\ndate: 2027-01-01\n---\nBody\n# План: на год',
    '---\nslug: short\ntitle: Short…\n---\n~~~md\n# Short…\n~~~\nBody',
    '---\nslug: note\ntitle: Note\n---\n# Different\n# Note',
    '---\nslug: other\ntitle: Title\n---\n\nBody'
  ]);
});

test('derive the publication date and sequence without exposing the prefix in the title', t => {
  const { dir, put, run } = fixture(t);
  put('Blog/2028-02-29-02 Вторая.md', '---\npublish: true\nslug: stable\n---\n# 2028-02-29-02 Вторая\nBody');
  const result = run('snapshot');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(join(dir, 'snapshot/posts/stable.md'), 'utf8'),
    '---\nslug: stable\ntitle: Вторая\ndate: 2028-02-29\nsequence: 2\n---\nBody');
});

for (const name of ['Без даты', '2027-02-29 День', '2027-01-01-1 День', '2027-01-01']) {
  test('reject invalid post name ' + name, t => {
    const { put, run } = fixture(t);
    put('Blog/' + name + '.md', '---\npublish: true\nslug: post\n---\nBody');
    assert.match(run('bad').stderr, /Invalid post filename/);
  });
}
