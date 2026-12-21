# weightle.ss

[![Weightless: Abliteration without the weights. Put your model on GLP.](themes/weightless/assets/social-preview.png)](https://weightle.ss/)

[Weightless](https://weightle.ss/) uses [Hugo](https://gohugo.io/) and the [Weightless theme](themes/weightless/). Blog posts live in [`content/blog/`](content/blog/). The [GLP specification](https://weightle.ss/spec/) comes from [msuiche/weightless](https://github.com/msuiche/weightless/blob/main/docs/spec/GLP.md).

## Contribute a post

1. Fork this repository and create a branch. You can also [create a file on GitHub](https://github.com/msuiche/weightle.ss/new/main/content/blog) without installing Hugo.
2. Add `content/blog/your-post-slug/index.md`. Use lowercase words separated by hyphens. The folder name becomes `/blog/your-post-slug/`.
3. Start with the example below. Use your name or handle, a publication date in UTC, and a short description for the blog index. Use `##` for sections; the theme supplies the title.
4. Add images beside `index.md` and reference them with descriptive alt text, for example `![Timing by model size](timing.png)`. Include sources for results and permission to publish any third-party material.
5. Open a pull request against `main`. The build checks Markdown and required fields. Maintainers review the post before merging. Keep changes to your post folder unless you also intend to propose a theme change.

```markdown
---
title: "How we measure response latency"
date: 2026-12-16
author: "Your name or handle"
description: "What time to first token captures and what it misses."
draft: false
---

A short first response can hide a long wait for the next token.

## Measurements

Report the hardware, model version, and sample size alongside the result.
```

Use `draft: true` while writing. Drafts and future-dated posts stay out of the production build, including [the blog feed](https://weightle.ss/blog/index.xml). Anyone with repository access can still read drafts. Never include credentials or private data. Raw HTML is disabled in Markdown.

For coauthors, use a YAML list:

```yaml
author:
  - "First Author"
  - "Second Author"
```

Each name links to `/author/<slug>/`. Add `content/author/<slug>/_index.md` with a description and links, plus a square `avatar.webp`, to create or complete that author's profile page.

## Talk slides

Edit the slides and speaker notes in [content/slides/index.html](content/slides/index.html).
The same folder holds the artwork, fonts, styles, controls, prebuilt interactive diagrams and licenses.
Hugo produces one self-contained presentation at `/slides/`. Both color modes use the same slides
and share the website's theme preference. No separate talk checkout, Node build or PDF export is needed.

Preview at <http://localhost:1313/slides/>. Use the arrow keys to navigate, `N` for notes and `P` to print.
Keep numbered links such as `/slides/#39` (the forward-pass diagram) stable when editing.

## Preview and build

Install [Hugo 0.160.1](https://github.com/gohugoio/hugo/releases/tag/v0.160.1) to match CI. No Node.js or theme submodule is required.

```sh
hugo new content blog/your-post-slug/index.md
hugo server --buildDrafts --buildFuture
```

Open <http://localhost:1313/blog/>. Check both color themes, narrow screens, links, and the author credit. Set `draft: false` when the post is ready.

```sh
hugo build --panicOnWarning --printPathWarnings
```

Hugo writes the static site to `public/`. Pull requests run build checks without deployment credentials. A push to `main` automatically publishes the latest passing production build. Contribution links appear on the next build after the repository becomes public.
