# Blog

A push to the private Obsidian backup dispatches the sync workflow on main.
Changes to main also rebuild the site. To retry, run **Sync blog content**.
The workflow selects publications, builds them with Hugo and Typo, and deploys
only the generated site to https://blog.seigiard.com/ via GitHub Pages.
Removing a publish flag removes the page on the next successful deployment.

Blog/index.md and Blog/Archive/index.md supply the two landing pages.
Both provide public metadata. The archive also displays its Markdown introduction.
The home page starts with posts. Omit slug and publish on both index notes.
Set `publish: false` to use the default page.

The home page lists 20 posts per page. The first three have larger headings.
The next seven use smaller excerpts, followed by ten title links. Later pages
show only dates and titles. Set `description` in a post's front matter to supply
its excerpt. With no description or a blank value, Hugo uses up to 200 characters
from the first suitable paragraph. The same description also appears in RSS.

Name blog posts `YYYY-MM-DD Title.md` or `YYYY-MM-DD-NN Title.md`.
The filename supplies the publication date. Higher two-digit sequences
come first on the same day, with an omitted sequence treated as 00.
Hugo sorts by ascending weight, so the build negates the combined date and sequence.
The prefix stays out of titles and URLs. The archive keeps its date property.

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

Install Hugo 0.173.2 and run `git submodule update --init` for Typo.
Run `npm run build -- /new/output/directory /new/site/directory` with the
snapshot from the sync step. Each build requires a fresh destination.
The renderer allows embedded HTML in trusted Markdown.

The home page and rss.xml list posts only. Standalone pages use their slug
and have no index entry. Published notes in Blog/Archive/ use /archive/{slug}/
and appear only in the archive index. Each needs a date (YYYY-MM-DD) and
can include a time (HH:MM). The vault holds the original posts imported from
Seigiard/seigiard.github.io at f73b9f4 and their recovered images. Some
legacy images still depend on external hosts.
