// EPUB 3.3 generator (reflowable). Server only. Produces an OCF container with:
//   mimetype (first, stored), META-INF/container.xml, OEBPS/content.opf,
//   OEBPS/nav.xhtml (EPUB 3 navigation), OEBPS/toc.ncx (for EPUB 2 readers),
//   OEBPS/styles.css, OEBPS/cover.xhtml, OEBPS/copyright.xhtml, OEBPS/chapter-N.xhtml.
// No remote resources are referenced, so readers work offline and epubcheck passes.
import crypto from 'node:crypto'
import type { CompileInput } from '@/lib/compile-validate'
import { contentToHtml, stripInvalidXml } from '@/lib/latex'
import { getStyle } from './html'
import { createZip } from './zip'

export const EPUB_MIME = 'application/epub+zip'

function x(text: string): string {
  return stripInvalidXml(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function xhtml(title: string, body: string, lang: string, extraHead = ''): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${lang}" xml:lang="${lang}">
<head>
<meta charset="UTF-8"/>
<title>${x(title)}</title>
<link rel="stylesheet" type="text/css" href="styles.css"/>${extraHead}
</head>
<body>
${body}
</body>
</html>
`
}

function css(data: CompileInput): string {
  const s = getStyle(data)
  const p = data.positions ?? {}
  const rules: string[] = []
  if (p.title?.hidden) rules.push('.cover h1{display:none}')
  if (p.subtitle?.hidden) rules.push('.cover .subtitle{display:none}')
  if (p.author?.hidden) rules.push('.cover .author{display:none}')
  const ch = p['chapter-title']
  if (ch?.align) rules.push(`.chapter-opener{text-align:${ch.align}}`)
  if (ch?.hidden) rules.push('.chapter-opener h1{display:none}')
  return `body{font-family:${s.body};line-height:1.6;margin:0 5%;color:#1a1a1a}
h1,h2,h3,h4{font-family:${s.heading};line-height:1.25;page-break-after:avoid;break-after:avoid}
p{margin:0 0 0.8em;text-align:justify;orphans:2;widows:2}
ul,ol{margin:0 0 0.8em 1.4em;padding:0}
li{margin-bottom:0.25em}
.cover{text-align:center;padding-top:20%}
.cover h1{font-size:2em;margin:0 0 0.4em}
.cover .subtitle{font-style:italic;color:#555;margin-bottom:2em}
.cover .author{font-weight:bold;letter-spacing:0.04em}
.cover .rule{width:3em;height:3px;background:${s.accent};margin:1.5em auto;border:0}
.copyright{font-size:0.8em;color:#666;margin-top:40%}
.copyright p{text-align:left}
.chapter-opener{margin:2em 0 1.5em}
.chapter-number{display:block;font-size:0.7em;font-weight:bold;letter-spacing:0.2em;text-transform:uppercase;color:${s.accent}}
.chapter-opener h1{font-size:1.5em;margin:0.2em 0 0}
.section-heading{margin:1.2em 0 0.5em}
h3.section-heading{font-size:1.15em}
h4.section-heading{font-size:1em}
nav ol{list-style:none;margin-left:0}
${rules.join('\n')}
`
}

export interface EpubOptions {
  /** Stable identifier for the book (uuid). A random one is used when omitted. */
  identifier?: string
  language?: string
  modified?: Date
}

export function chapterTitle(title: string, index: number): string {
  return title.trim() || `Chapter ${index + 1}`
}

export function buildEpub(data: CompileInput, options: EpubOptions = {}): Buffer {
  const lang = options.language && /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*$/.test(options.language) ? options.language : 'en'
  const id = options.identifier && /^[0-9a-f-]{36}$/i.test(options.identifier) ? options.identifier : crypto.randomUUID()
  const modified = options.modified ?? new Date()
  const stamp = modified.toISOString().replace(/\.\d{3}Z$/, 'Z')
  const year = modified.getUTCFullYear()
  const title = data.title.trim() || 'Untitled'
  const author = data.author.trim() || 'Unknown author'

  const chapters = data.chapters.map((c, i) => ({
    file: `chapter-${i + 1}.xhtml`,
    id: `chapter-${i + 1}`,
    title: chapterTitle(c.title, i),
    body: contentToHtml(c.content),
  }))

  const cover = xhtml(
    title,
    `<section class="cover" epub:type="cover titlepage">
<h1>${x(title)}</h1>
${data.subtitle?.trim() ? `<p class="subtitle">${x(data.subtitle.trim())}</p>` : ''}
<hr class="rule"/>
<p class="author">${x(author)}</p>
</section>`,
    lang
  )

  const copyright = xhtml(
    `Copyright`,
    `<section class="copyright" epub:type="copyright-page">
<p><strong>${x(title)}</strong></p>
<p>Copyright &#169; ${year} ${x(author)}. All rights reserved.</p>
<p>No part of this publication may be reproduced, distributed, or transmitted in any form or by any means without the prior written permission of the author.</p>
</section>`,
    lang
  )

  const chapterDocs = chapters.map((c, i) =>
    xhtml(
      c.title,
      `<section epub:type="chapter" aria-labelledby="h-${c.id}">
<header class="chapter-opener">
<span class="chapter-number">${String(i + 1).padStart(2, '0')}</span>
<h1 id="h-${c.id}">${x(c.title)}</h1>
</header>
${c.body}
</section>`,
      lang
    )
  )

  const nav = xhtml(
    'Contents',
    `<nav epub:type="toc" id="toc">
<h1>Contents</h1>
<ol>
${chapters.map((c) => `<li><a href="${c.file}">${x(c.title)}</a></li>`).join('\n')}
</ol>
</nav>
<nav epub:type="landmarks" id="landmarks" hidden="hidden">
<ol>
<li><a epub:type="cover" href="cover.xhtml">Cover</a></li>
<li><a epub:type="toc" href="nav.xhtml">Contents</a></li>
<li><a epub:type="bodymatter" href="${chapters[0]?.file ?? 'cover.xhtml'}">Start</a></li>
</ol>
</nav>`,
    lang
  )

  const ncx = `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1" xml:lang="${lang}">
<head>
<meta name="dtb:uid" content="urn:uuid:${id}"/>
<meta name="dtb:depth" content="1"/>
<meta name="dtb:totalPageCount" content="0"/>
<meta name="dtb:maxPageNumber" content="0"/>
</head>
<docTitle><text>${x(title)}</text></docTitle>
<navMap>
${chapters
  .map(
    (c, i) => `<navPoint id="np-${i + 1}" playOrder="${i + 1}"><navLabel><text>${x(c.title)}</text></navLabel><content src="${c.file}"/></navPoint>`
  )
  .join('\n')}
</navMap>
</ncx>
`

  const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id" xml:lang="${lang}">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="book-id">urn:uuid:${id}</dc:identifier>
<dc:title>${x(title)}</dc:title>
<dc:creator id="creator">${x(author)}</dc:creator>
<dc:language>${lang}</dc:language>
<dc:rights>Copyright ${year} ${x(author)}. All rights reserved.</dc:rights>
${data.subtitle?.trim() ? `<dc:description>${x(data.subtitle.trim())}</dc:description>\n` : ''}<meta property="dcterms:modified">${stamp}</meta>
</metadata>
<manifest>
<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
<item id="css" href="styles.css" media-type="text/css"/>
<item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>
<item id="copyright" href="copyright.xhtml" media-type="application/xhtml+xml"/>
${chapters.map((c) => `<item id="${c.id}" href="${c.file}" media-type="application/xhtml+xml"/>`).join('\n')}
</manifest>
<spine toc="ncx">
<itemref idref="cover"/>
<itemref idref="copyright" linear="yes"/>
<itemref idref="nav"/>
${chapters.map((c) => `<itemref idref="${c.id}"/>`).join('\n')}
</spine>
</package>
`

  const container = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles>
<rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
</rootfiles>
</container>
`

  return createZip(
    [
      { name: 'mimetype', data: EPUB_MIME, store: true },
      { name: 'META-INF/container.xml', data: container },
      { name: 'OEBPS/content.opf', data: opf },
      { name: 'OEBPS/nav.xhtml', data: nav },
      { name: 'OEBPS/toc.ncx', data: ncx },
      { name: 'OEBPS/styles.css', data: css(data) },
      { name: 'OEBPS/cover.xhtml', data: cover },
      { name: 'OEBPS/copyright.xhtml', data: copyright },
      ...chapters.map((c, i) => ({ name: `OEBPS/${c.file}`, data: chapterDocs[i] })),
    ],
    modified
  )
}

/** File name for a download: ASCII slug of the title, never empty, no path characters. */
export function downloadName(title: string, ext: 'epub' | 'html'): string {
  const slug = title
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_-]+/g, '-')
    .toLowerCase()
    .slice(0, 80)
    .replace(/^-+|-+$/g, '')
  return `${slug || 'ebook'}.${ext}`
}
