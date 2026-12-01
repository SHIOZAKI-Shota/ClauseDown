export const LEGAL_CSS = `
:root {
  --cd-paper: #ffffff;
  --cd-ink: #1b1b1f;
  --cd-ink-soft: #55565e;
  --cd-rule: #3a3b42;
  --cd-rule-soft: #d4d5da;
  --cd-head-bg: #f2f3f5;
  --cd-chg-bg: transparent;
  --cd-missing: #c02626;
  --cd-missing-bg: #fde8e8;
  --pele-bg: var(--cd-paper);
  --pele-fg: var(--cd-ink);
  --pele-muted: var(--cd-ink-soft);
  --pele-line: var(--cd-ink-soft);
  --pele-surface: #f6f7f9;
  --pele-surface-alt: #eceef2;
  --pele-border: #c9cbd2;
  --pele-accent: #3446c9;
  --cd-ins: #1d4ed8;
  --cd-del: #c02626;
}

.cd-doc, .cd-compare, .cd-inline {
  /* 書式はリポジトリの設定で変えられる（--cd-font など） */
  font-family: var(--cd-font, "Yu Mincho", "YuMincho", "MS Mincho", "Hiragino Mincho ProN", serif);
  font-size: var(--cd-size, 10.5pt);
  line-height: var(--cd-line, 1.8);
  color: var(--cd-ink);
}

.cd-doc p, .cd-compare p, .cd-inline p {
  margin: 0;
}

.cd-title {
  font-size: 1.5em;
  text-align: center;
  font-weight: normal;
  margin: 0 0 1.5em;
  letter-spacing: 0.2em;
}

.cd-preamble {
  margin-bottom: 1em;
  text-indent: 1em;
}

/* 章・附則の見出しは中央 */
.cd-chapter-title {
  font-size: 1em;
  font-weight: normal;
  margin: 1.4em 0 0.6em;
  text-align: center;
  letter-spacing: 0.1em;
}

.cd-supplement > .cd-chapter-title {
  letter-spacing: 0.5em;
}

.cd-article {
  margin-bottom: 0.2em;

  & + .cd-article {
    margin-top: 0.6em;
  }
}

.cd-art-title {
  padding-left: 1em;
}

.cd-art-head {
  font-weight: bold;
}

/* ぶら下げインデント：2行目以降を番号の幅だけ下げる */
.cd-para {
  padding-left: 1em;
  text-indent: -1em;
}

.cd-item {
  &.cd-lv1 {
    padding-left: 2em;
    text-indent: -1em;
  }

  &.cd-lv2 {
    padding-left: 3em;
    text-indent: -1em;
  }

  &.cd-lv3 {
    padding-left: 4em;
    text-indent: -1em;
  }

  &.cd-lv4 {
    padding-left: 5em;
    text-indent: -1em;
  }
}

/* 下位の階層ほど下げる（条 → 項 → 号 → 細分）。条番号のある最初の行だけは条の位置 */
.cd-indent-nested {
  .cd-article {
    .cd-para:not(.cd-first) {
      padding-left: 2em;
    }

    .cd-item {
      &.cd-lv1 {
        padding-left: 3em;
      }

      &.cd-lv2 {
        padding-left: 4em;
      }

      &.cd-lv3 {
        padding-left: 5em;
      }

      &.cd-lv4 {
        padding-left: 6em;
      }
    }

    .cd-attach {
      &.cd-lv1 {
        padding-left: 2em;
      }

      &.cd-lv2 {
        padding-left: 3em;
      }

      &.cd-lv3 {
        padding-left: 4em;
      }

      &.cd-lv4 {
        padding-left: 5em;
      }
    }
  }
}

.cd-hang-text {
  .cd-para, .cd-item {
    display: flex;
    text-indent: 0;
  }

  .cd-para {
    padding-left: 0;
  }

  .cd-item {
    &.cd-lv1 {
      padding-left: 1em;
    }

    &.cd-lv2 {
      padding-left: 2em;
    }

    &.cd-lv3 {
      padding-left: 3em;
    }

    &.cd-lv4 {
      padding-left: 4em;
    }
  }

  &.cd-indent-nested {
    .cd-article {
      .cd-para:not(.cd-first) {
        padding-left: 1em;
      }

      .cd-item {
        &.cd-lv1 {
          padding-left: 2em;
        }

        &.cd-lv2 {
          padding-left: 3em;
        }

        &.cd-lv3 {
          padding-left: 4em;
        }

        &.cd-lv4 {
          padding-left: 5em;
        }
      }
    }
  }

  .cd-lbl {
    flex: none;
    white-space: pre;
  }

  .cd-txt {
    flex: 1;
    min-width: 0;
  }
}

.cd-closing {
  margin-top: 2em;
}

.cd-mdsig-table {
  margin: 1em 0;
  text-indent: 0;
  hyphens: manual;

  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.72em;
    line-height: 1.4;
    text-align: left;
  }

  caption {
    text-align: left;
    font-weight: 700;
    padding-bottom: 0.3em;
  }

  th, td {
    border: 1px solid #999;
    padding: 0.2em 0.4em;
    vertical-align: top;
    overflow-wrap: break-word;
  }

  th {
    background: #f2f2f2;
    font-weight: 600;
    white-space: nowrap;
  }

  .mdsig-unsigned td {
    color: #777;
  }

  .mdsig-invalid td, .mdsig-malformed td, .mdsig-unsupported td {
    color: #b91c1c;
  }

  .mdsig-empty {
    color: #777;
  }
}

/* 海外の書式。欧文書体・両端揃え・番号の幅に合わせたぶら下げ */
.cd-latin {
  font-family: var(--cd-latin-font, "Times New Roman", Times, var(--cd-font, "Yu Mincho", serif));
  line-height: var(--cd-line, 1.5);
  text-align: justify;
  hyphens: auto;

  .cd-title {
    letter-spacing: 0;
    font-weight: bold;
  }

  .cd-chapter-title, .cd-supplement > .cd-chapter-title {
    letter-spacing: 0;
    font-weight: bold;
    margin: 1.6em 0 0.8em;
  }

  .cd-article + .cd-article {
    margin-top: 0.9em;
  }

  .cd-para, .cd-item {
    padding-left: 0;
    text-indent: 0;
    margin-top: 0.35em;
  }

  .cd-num {
    display: inline-block;
    min-width: 2.25em;
    text-indent: 0;
  }

  .cd-art-label {
    display: inline;
    min-width: 0;
    font-weight: bold;
  }

  .cd-art-name {
    font-weight: bold;
  }

  .cd-art-head {
    font-weight: normal;
  }

  .cd-para:has(> .cd-num:first-child:not(.cd-art-label)) {
    padding-left: 2.5em;
    text-indent: -2.5em;
  }

  .cd-item {
    &.cd-lv1 {
      padding-left: 5em;
      text-indent: -2.5em;
    }

    &.cd-lv2 {
      padding-left: 7.5em;
      text-indent: -2.5em;
    }

    &.cd-lv3 {
      padding-left: 10em;
      text-indent: -2.5em;
    }

    &.cd-lv4 {
      padding-left: 12.5em;
      text-indent: -2.5em;
    }
  }

  .cd-attach {
    &.cd-lv1 {
      padding-left: 2.5em;
    }

    &.cd-lv2 {
      padding-left: 5em;
    }

    &.cd-lv3 {
      padding-left: 7.5em;
    }

    &.cd-lv4 {
      padding-left: 10em;
    }
  }

  .cd-stacked, .cd-art-title {
    text-align: center;
    padding-left: 0;
  }

  .cd-stacked .cd-art-label {
    font-weight: normal;
    font-style: italic;
  }
}

.cd-style-fr .cd-stacked .cd-art-label {
  font-style: normal;
  font-weight: bold;
}

.cd-style-us-law .cd-art-name, .cd-style-us-law .cd-chapter-title {
  text-transform: uppercase;
}

.cd-style-uk-law .cd-chapter-title, .cd-style-eu .cd-chapter-title {
  text-transform: uppercase;
}

.cd-missing {
  color: var(--cd-missing);
  background: var(--cd-missing-bg);
}

/* 項・号の下の表と図。字下げを本文にそろえる */
.cd-attach {
  margin: 0.4em 0 0.6em;

  &.cd-lv1 {
    padding-left: 1em;
  }

  &.cd-lv2 {
    padding-left: 2em;
  }

  &.cd-lv3 {
    padding-left: 3em;
  }

  &.cd-lv4 {
    padding-left: 4em;
  }
}

.cd-block table, .cd-appendix table {
  border-collapse: collapse;
  margin: 0.3em 0;
}

.cd-block th, .cd-block td, .cd-appendix th, .cd-appendix td {
  border: 1px solid var(--cd-rule);
  padding: 0.15em 0.7em;
  text-indent: 0;
  text-align: left;
}

.cd-block th, .cd-appendix th {
  background: var(--cd-head-bg);
  font-weight: normal;
}

.cd-figure {
  margin: 0.4em 0;
  text-indent: 0;

  svg {
    max-width: 100%;
    height: auto;
  }
}

.cd-doc img, .cd-compare img, .cd-inline img {
  max-width: 100%;
  height: auto;
  vertical-align: middle;
}

.cd-doc img.cd-seal, .cd-compare img.cd-seal, .cd-inline img.cd-seal {
  display: inline-block;
  width: auto;
  max-width: none;
  margin-left: -2mm;
  vertical-align: middle;
  mix-blend-mode: multiply;
}

.cd-doc img.cd-sign, .cd-compare img.cd-sign, .cd-inline img.cd-sign {
  display: inline-block;
  width: auto;
  max-width: none;
  vertical-align: bottom;
}

.cd-figure-error {
  color: var(--cd-missing);
  font-size: 9pt;

  pre {
    white-space: pre-wrap;
    color: var(--cd-ink-soft);
    margin: 0.3em 0 0;
  }
}

.cd-cover {
  text-indent: 0;

  p {
    margin: 0.4em 0;
  }

  img {
    max-width: 100%;
  }
}

.cd-toc {
  text-indent: 0;
  margin: 0 0 1em;
}

.cd-toc-title {
  text-align: center;
  letter-spacing: 0.5em;
  margin: 0 0 1em !important;
}

.cd-latin .cd-toc-title {
  letter-spacing: normal;
  font-weight: bold;
}

.cd-toc {
  ol {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  li {
    margin: 0.15em 0;

    &.cd-toc-chapter {
      margin-top: 0.6em;
    }

    &.cd-toc-article {
      padding-left: 1em;
    }
  }

  a {
    display: flex;
    align-items: baseline;
    color: inherit;
    text-decoration: none;
  }
}

.cd-toc-leader {
  flex: 1;
  min-width: 2em;
  margin: 0 0.4em;
  border-bottom: 1px dotted var(--cd-ink-soft);
  transform: translateY(-0.3em);
}

.cd-toc-page {
  min-width: 2em;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.cd-appendix {
  margin-top: 2em;
  break-before: page;
}

.cd-appendix-title {
  font-size: 1em;
  font-weight: normal;
  margin: 0 0 0.6em;
}

.cd-appendix p {
  margin: 0.3em 0;
}

.cd-compare {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;

  caption {
    font-size: 12pt;
    margin-bottom: 0.6em;
  }

  th, td {
    border: 1px solid var(--cd-rule);
    padding: 0.3em 0.6em;
    vertical-align: top;
  }

  th {
    font-weight: normal;
    background: var(--cd-head-bg);
  }

  td p {
    padding-left: 1em;
    text-indent: -1em;
  }

  .cd-chg {
    text-decoration: underline;
    text-underline-offset: 0.2em;
    background: var(--cd-chg-bg);
  }

  .cd-omit td {
    text-align: center;
  }
}

.cd-inline {
  p {
    padding-left: 1em;
    text-indent: -1em;
  }

  .cd-row-chapter p:first-child {
    text-align: center;
    padding-left: 0;
    text-indent: 0;
  }

  .cd-omit {
    text-align: center;
    color: var(--cd-ink-soft);
  }
}

.cd-inline-row + .cd-inline-row {
  margin-top: 0.6em;
}

.cd-ins {
  color: var(--cd-ins);
  text-decoration: underline;
  text-underline-offset: 0.2em;
}

.cd-del {
  color: var(--cd-del);
  text-decoration: line-through;
}

td[rowspan], th[rowspan] {
  vertical-align: middle;
}

.cd-fixed {
  table-layout: fixed;
  width: 100%;

  td, th {
    overflow-wrap: anywhere;
  }
}

.cd-doc {
  @media screen {
    .cd-break {
      position: relative;
      margin-top: 2.6em;

      &::before {
        content: '';
        position: absolute;
        left: 0;
        right: 0;
        top: -1.3em;
        border-top: 1px dashed var(--cd-ink-soft);
      }
    }

    .cd-cover, .cd-toc {
      padding-bottom: 1.6em;
      margin-bottom: 2em;
      border-bottom: 1px dashed var(--cd-ink-soft);
    }

    .cd-cover {
      padding-top: 1em;
    }

    .cd-break::after {
      content: var(--cd-break-label, '改ページ');
      position: absolute;
      left: 50%;
      top: -1.3em;
      transform: translate(-50%, -50%);
      padding: 0 8px;
      background: var(--cd-paper);
      font-size: 10px;
      line-height: 1;
      color: var(--cd-ink-soft);
      text-indent: 0;
    }
  }
}

@media print {
  .cd-article {
    break-inside: avoid;
  }

  .cd-compare tr {
    break-inside: avoid;
  }

  .cd-cover {
    display: flex;
    flex-direction: column;
    justify-content: center;
    min-height: 100vh;
    break-after: page;
  }

  .cd-toc {
    break-after: page;

    li {
      break-inside: avoid;
    }
  }
}
`
