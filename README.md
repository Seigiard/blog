# Blog content sync

A push to the private Obsidian backup dispatches the sync workflow on main.
For a retry, run **Sync blog content** in GitHub Actions. Each run reads
the latest backup and builds a fresh snapshot. No site is deployed.

The Actions artifact `blog-content` lasts one day. It contains a manifest,
Markdown posts from Blog/, archived notes from Blog/Archive/, standalone
pages from other folders, and referenced images. A new snapshot omits notes whose publish flag was removed or turned
off. Prior artifacts remain available until expiry.

Blog/index.md and Blog/Archive/index.md supply the two landing pages.
Their title, optional description and Markdown introduction are public by
default. Omit slug and publish. Set `publish: false` to use the default page.

All other notes require YAML boolean `publish: true`. Selected notes must pass
the vault's note-schema.json and have unique slugs. The exporter keeps the
title, slug, date, topics, description and language. The note body is included
verbatim except for basic Markdown and Obsidian image embeds. Review body
content before publication. Internal note links still need a rendering policy.

## Local verification

Use Node 24 and run `npm ci --ignore-scripts`. Download and verify the bundled
Note Schema CLI as in the sync workflow. Then run:

```sh
NOTE_SCHEMA_CLI=/path/to/lint.mjs npm test
npm run sync -- /path/to/vault /new/output/directory /path/to/lint.mjs
```

Keep output outside both repositories. Only the private vault repository
needs BLOG_DISPATCH_TOKEN (Actions write on this repository). VAULT_READ_KEY
is a read-only deploy key for the vault. Limit access to workflow edits since
the key can read the entire backup.

## Local blog preview

Download the latest successful `blog-content` artifact and extract it outside
the checkout. Run `bun run build /path/to/blog-content /new/output/directory`
with Bun 1.3.14. Open the generated index.html locally. Each build requires a
fresh directory so unpublished pages cannot survive from an earlier snapshot.

The home page and rss.xml list posts only. Standalone pages use their slug
and have no index entry. Published notes in Blog/Archive/ use /archive/{slug}/
and appear only in the archive index. Each needs a date (YYYY-MM-DD) and
can include a time (HH:MM). The vault holds the original posts imported from
Seigiard/seigiard.github.io at f73b9f4 and their recovered images. Some
legacy images still depend on external hosts.

This preview renders trusted Markdown with embedded HTML. It is not a
deployment workflow. The RSS links assume https://blog.seigiard.com/.
