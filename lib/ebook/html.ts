// Builds the typeset, print-ready HTML book (6 x 9 in trade size) used for the
// in-app preview, the HTML download and the browser "Save as PDF" print flow.
// Every user-controlled string is escaped; style values are validated in
// lib/compile-validate.ts before they reach the <style> block.
import { templates } from "@/lib/templates";
import type { CompileInput } from "@/lib/compile-validate";
import { contentToHtml, stripInvalidXml } from "@/lib/latex";

export function esc(text: string): string {
  return stripInvalidXml(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/* ================================================================
   Each template has a distinct cover page + chapter styling.
   Standard trade-book trim size: 6 in x 9 in.
   ================================================================ */

export function getStyle(data: CompileInput) {
  // A validated inline style (user templates) wins over built-in lookup.
  if (data.style) {
    return {
      heading: data.style.fonts.heading,
      body: data.style.fonts.body,
      accent: data.style.accentColor,
      style: data.style.coverStyle as string,
    };
  }
  const tpl = templates.find((t) => t.id === data.templateId);
  return {
    heading: tpl?.fonts.heading ?? "Georgia, serif",
    body: tpl?.fonts.body ?? "Georgia, serif",
    accent: tpl?.accentColor ?? "#2563EB",
    style: (tpl?.coverStyle ?? "classic") as string,
  };
}

/* Builds CSS for user-adjusted element positions. All values are validated numbers
   or enum members (see lib/compile-validate.ts), so nothing user-controlled is free text. */
function positionCss(positions: CompileInput["positions"]): string {
  if (!positions) return "";
  const num = (n: number) => String(Math.round(n * 100) / 100);
  const css: string[] = [];
  const coverSelectors: Record<string, string> = {
    title: ".cover h1",
    subtitle: ".cover .subtitle",
    author: ".cover .author-line",
  };
  for (const [key, selector] of Object.entries(coverSelectors)) {
    const p = positions[key as keyof typeof positions];
    if (!p) continue;
    if (p.hidden) {
      css.push(`${selector}{display:none}`);
      continue;
    }
    const rules: string[] = [];
    if (p.x !== undefined || p.y !== undefined) {
      rules.push(
        "position:absolute",
        `left:${num(p.x ?? 50)}%`,
        `top:${num(p.y ?? 50)}%`,
        "transform:translate(-50%,-50%)",
        "width:80%",
        "text-align:center",
        "margin:0"
      );
    }
    if (p.fontSize !== undefined) rules.push(`font-size:${num(p.fontSize)}pt`);
    if (rules.length) css.push(`${selector}{${rules.join(";")}}`);
  }
  const ch = positions["chapter-title"];
  if (ch) {
    if (ch.hidden) css.push(".ch-title{display:none}");
    if (ch.align) {
      css.push(`.chapter-opener{text-align:${ch.align}}`);
      if (ch.align === "center") css.push(".ch-rule{margin-left:auto;margin-right:auto}");
      if (ch.align === "right") css.push(".ch-rule{margin-left:auto}");
    }
    // y shifts every chapter heading down by a share of the 9in page height
    if (ch.y !== undefined) css.push(`.chapter-opener{margin-top:${num(ch.y * 0.09)}in}`);
    if (ch.fontSize !== undefined) css.push(`.ch-title{font-size:${num(ch.fontSize)}pt}`);
  }
  return css.join("\n");
}

export function buildHtml(data: CompileInput): string {
  const s = getStyle(data);
  const year = new Date().getFullYear();

  /* ---------- cover page per template style ---------- */
  const coverMap: Record<string, string> = {
    classic: `
      <div class="page cover">
        <div class="cover-inner cover-classic">
          <div class="ornament">&mdash;&mdash;&mdash;</div>
          <h1>${esc(data.title)}</h1>
          ${data.subtitle ? `<p class="subtitle">${esc(data.subtitle)}</p>` : ""}
          <div class="author-line">${esc(data.author)}</div>
        </div>
      </div>`,
    modern: `
      <div class="page cover">
        <div class="cover-inner cover-modern">
          <span class="cover-accent-bar"></span>
          <h1>${esc(data.title)}</h1>
          ${data.subtitle ? `<p class="subtitle">${esc(data.subtitle)}</p>` : ""}
          <p class="author-line">${esc(data.author)}</p>
        </div>
      </div>`,
    bold: `
      <div class="page cover">
        <div class="cover-inner cover-bold">
          <h1>${esc(data.title)}</h1>
          ${data.subtitle ? `<p class="subtitle">${esc(data.subtitle)}</p>` : ""}
          <div class="bold-divider"></div>
          <p class="author-line">${esc(data.author)}</p>
        </div>
      </div>`,
    elegant: `
      <div class="page cover">
        <div class="cover-inner cover-elegant">
          <div class="elegant-border">
            <h1>${esc(data.title)}</h1>
            ${data.subtitle ? `<p class="subtitle">${esc(data.subtitle)}</p>` : ""}
            <p class="author-line">${esc(data.author)}</p>
          </div>
        </div>
      </div>`,
    technical: `
      <div class="page cover">
        <div class="cover-inner cover-technical">
          <div class="tech-label">TECHNICAL REFERENCE</div>
          <h1>${esc(data.title)}</h1>
          ${data.subtitle ? `<p class="subtitle">${esc(data.subtitle)}</p>` : ""}
          <p class="author-line">${esc(data.author)}</p>
          <div class="tech-version">${year}</div>
        </div>
      </div>`,
    creative: `
      <div class="page cover">
        <div class="cover-inner cover-creative">
          <h1>${esc(data.title)}</h1>
          ${data.subtitle ? `<p class="subtitle">${esc(data.subtitle)}</p>` : ""}
          <div class="creative-swoosh"></div>
          <p class="author-line">${esc(data.author)}</p>
        </div>
      </div>`,
  };

  const cover = coverMap[s.style] || coverMap.classic;

  /* ---------- copyright page ---------- */
  const copyright = `
    <div class="page copyright-page">
      <div class="copyright-content">
        <p class="cp-title">${esc(data.title)}</p>
        ${data.subtitle ? `<p class="cp-sub">${esc(data.subtitle)}</p>` : ""}
        <br/>
        <p>Copyright &copy; ${year} ${esc(data.author)}</p>
        <p>All rights reserved.</p>
        <br/>
        <p>No part of this publication may be reproduced, distributed, or transmitted in any form or by any means without the prior written permission of the author.</p>
        <br/>
        <p>First Edition: ${new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" })}</p>
      </div>
    </div>`;

  /* ---------- table of contents ---------- */
  const tocItems = data.chapters
    .map(
      (ch, i) =>
        `<li>
          <span class="toc-num">${String(i + 1).padStart(2, "0")}</span>
          <span class="toc-dot"></span>
          <span class="toc-label">${esc(ch.title)}</span>
        </li>`
    )
    .join("\n");

  const toc = `
    <div class="page toc-page">
      <h2 class="toc-heading">Contents</h2>
      <ol class="toc-list">${tocItems}</ol>
    </div>`;

  /* ---------- chapter pages ---------- */
  const chapters = data.chapters
    .map(
      (ch, i) => `
    <div class="page chapter-page">
      <div class="chapter-opener">
        <span class="ch-number">${String(i + 1).padStart(2, "0")}</span>
        <h2 class="ch-title">${esc(ch.title)}</h2>
        <div class="ch-rule"></div>
      </div>
      <div class="chapter-body">${contentToHtml(ch.content)}</div>
      <div class="page-footer">${esc(data.title)} &mdash; ${i + 1}</div>
    </div>`
    )
    .join("\n");

  /* ---------- full HTML ---------- */
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${esc(data.title)}</title>
<meta name="author" content="${esc(data.author)}"/>
<meta name="generator" content="eBook Generator"/>
<link rel="preconnect" href="https://fonts.googleapis.com"/>
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/>
<link href="https://fonts.googleapis.com/css2?family=Libre+Baskerville:ital,wght@0,400;0,700;1,400&family=Inter:wght@400;500;600;700&family=Playfair+Display:ital,wght@0,400;0,700;1,400&family=Source+Code+Pro:wght@400;600&family=Merriweather:ital,wght@0,400;0,700;1,400&family=Lora:ital,wght@0,400;0,700;1,400&family=Nunito:wght@400;600;700&family=Cormorant+Garamond:ital,wght@0,400;0,700;1,400&display=swap" rel="stylesheet"/>
<style>
/* ===== RESET & BASE ===== */
*{margin:0;padding:0;box-sizing:border-box}
html{font-size:11pt}
body{
  font-family:${s.body};
  color:#1a1a1a;
  background:#e8e8e8;
  line-height:1.75;
  overflow-wrap:anywhere;
  -webkit-font-smoothing:antialiased;
}

/* ===== PAGE (6 x 9 in trade-book) ===== */
.page{
  width:6in;
  min-height:9in;
  margin:24px auto;
  background:#fff;
  padding:0.85in 0.75in 0.7in;
  box-shadow:0 2px 16px rgba(0,0,0,.12);
  position:relative;
  overflow:hidden;
}

/* ===== PRINT / SAVE AS PDF =====
   Each .page starts on a new sheet. Content pages flow across as many sheets as
   they need (nothing is clipped); the page margins come from @page. The cover is
   the first sheet and has no margin so its background fills the page. */
@page{
  size:6in 9in;
  margin:0.8in 0.7in 0.75in;
  @bottom-center{content:counter(page);font-size:8pt;color:#999}
}
@page :first{margin:0;@bottom-center{content:none}}
@media print{
  html,body{
    background:#fff;
    -webkit-print-color-adjust:exact;
    print-color-adjust:exact;
  }
  .page{
    width:auto;height:auto;min-height:0;
    margin:0;padding:0;
    box-shadow:none;
    overflow:visible;
    break-after:page;
    page-break-after:always;
  }
  .page:last-child{break-after:auto;page-break-after:auto}
  .page.cover{width:6in;height:9in;overflow:hidden}
  .cover-inner{height:9in}
  .copyright-page{min-height:7.3in}
  .toc-page,.chapter-page{padding-top:0.4in}
  .toc-list li{break-inside:avoid}
  .chapter-opener,.ch-title,.section-heading{break-after:avoid;page-break-after:avoid}
  .chapter-body p,.chapter-body li{orphans:3;widows:3}
  .page-footer{display:none}
}

/* ===== COVER PAGE - shared ===== */
.cover{padding:0}
.cover-inner{
  width:100%;height:9in;
  display:flex;flex-direction:column;
  align-items:center;justify-content:center;
  text-align:center;
  padding:1in 0.75in;
}
.cover h1{
  font-family:${s.heading};
  font-size:2rem;font-weight:700;
  line-height:1.2;letter-spacing:-0.02em;
  color:#0a0a0a;margin-bottom:0.4rem;
}
.cover .subtitle{
  font-size:0.95rem;color:#555;
  font-style:italic;margin-bottom:1.5rem;
}
.cover .author-line{
  font-size:0.9rem;font-weight:600;
  color:#333;letter-spacing:0.04em;
}

/* -- classic -- */
.cover-classic .ornament{
  color:${s.accent};font-size:1.2rem;
  letter-spacing:0.5em;margin-bottom:2rem;
}
/* -- modern -- */
.cover-modern{justify-content:flex-end;align-items:flex-start;text-align:left}
.cover-modern h1{font-size:2.2rem}
.cover-accent-bar{
  width:48px;height:4px;background:${s.accent};
  border-radius:2px;margin-bottom:1.2rem;
}
/* -- bold -- */
.cover-bold{background:${s.accent}}
.cover-bold h1{color:#fff;font-size:2.4rem}
.cover-bold .subtitle{color:rgba(255,255,255,.75)}
.cover-bold .author-line{color:rgba(255,255,255,.9)}
.cover-bold .bold-divider{
  width:60px;height:2px;background:rgba(255,255,255,.4);
  margin:1rem auto 1.2rem;
}
/* -- elegant -- */
.cover-elegant .elegant-border{
  border:2px solid ${s.accent};
  padding:2.5rem 2rem;
}
/* -- technical -- */
.cover-technical{align-items:flex-start;text-align:left;justify-content:flex-start;padding-top:2in}
.cover-technical .tech-label{
  font-size:0.6rem;font-weight:700;
  text-transform:uppercase;letter-spacing:0.2em;
  color:${s.accent};margin-bottom:1rem;
  border:1px solid ${s.accent};padding:0.2rem 0.6rem;
  display:inline-block;
}
.cover-technical h1{font-size:1.8rem;margin-bottom:0.3rem}
.cover-technical .tech-version{
  position:absolute;bottom:1in;left:0.75in;
  font-size:0.75rem;color:#999;font-family:monospace;
}
/* -- creative -- */
.cover-creative .creative-swoosh{
  width:80px;height:3px;
  background:linear-gradient(90deg,${s.accent},transparent);
  margin:1.2rem auto;border-radius:2px;
}

/* ===== COPYRIGHT ===== */
.copyright-page{display:flex;align-items:flex-end}
.copyright-content{font-size:0.75rem;color:#777;line-height:1.7}
.copyright-content p{margin-bottom:0.15rem}
.cp-title{font-weight:700;color:#333;font-size:0.8rem}
.cp-sub{font-style:italic;color:#555}

/* ===== TABLE OF CONTENTS ===== */
.toc-page{padding-top:1.4in}
.toc-heading{
  font-family:${s.heading};
  font-size:1.3rem;font-weight:700;
  margin-bottom:1.5rem;color:#0a0a0a;
  letter-spacing:-0.01em;
}
.toc-list{list-style:none;counter-reset:toc}
.toc-list li{
  display:flex;align-items:baseline;
  gap:0.5rem;padding:0.5rem 0;
  border-bottom:1px solid #f0f0f0;
  font-size:0.9rem;
}
.toc-num{
  font-weight:700;color:${s.accent};
  font-size:0.8rem;min-width:1.6rem;
  font-variant-numeric:tabular-nums;
}
.toc-dot{
  flex:1;border-bottom:1px dotted #ccc;
  margin-bottom:0.25rem;
}
.toc-label{color:#333}

/* ===== CHAPTER PAGES ===== */
.chapter-page{padding-top:1.2in}
.chapter-opener{margin-bottom:1.8rem}
.ch-number{
  display:block;
  font-size:0.65rem;font-weight:700;
  text-transform:uppercase;letter-spacing:0.2em;
  color:${s.accent};margin-bottom:0.3rem;
}
.ch-title{
  font-family:${s.heading};
  font-size:1.5rem;font-weight:700;
  color:#0a0a0a;line-height:1.25;
  letter-spacing:-0.01em;
}
.ch-rule{
  width:2.5rem;height:2.5px;
  background:${s.accent};margin-top:0.8rem;
  border-radius:1px;
}
.chapter-body p{
  margin-bottom:0.85rem;
  text-align:justify;
  hyphens:auto;
}
.chapter-body ul,.chapter-body ol{
  margin:0 0 0.85rem;padding-left:1.4rem;
}
.chapter-body li{margin-bottom:0.25rem}
.chapter-body .section-heading{
  font-family:${s.heading};
  font-weight:700;color:#0a0a0a;
  margin:1.4rem 0 0.6rem;line-height:1.3;
}
.chapter-body h3.section-heading{font-size:1.1rem}
.chapter-body h4.section-heading{font-size:0.95rem}
.chapter-body ul{list-style:disc}
.chapter-body ol{list-style:decimal}
.page-footer{
  position:absolute;bottom:0.5in;left:0.75in;right:0.75in;
  text-align:center;
  font-size:0.65rem;color:#bbb;
  border-top:1px solid #eee;
  padding-top:0.4rem;
}

/* ===== USER POSITION OVERRIDES ===== */
.cover-inner{position:relative}
${positionCss(data.positions)}
</style>
</head>
<body>
${cover}
${copyright}
${toc}
${chapters}
</body>
</html>`;
}
