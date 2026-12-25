/**
 * A small Word (.docx) writer: headings, paragraphs, pictures and page breaks. A .docx is a zip
 * of XML files; we write only what Word, LibreOffice and Google Docs need to open it, with
 * fflate (MIT), which Inkstay already uses for zips (docs/adr/0011).
 */
import { zipSync } from 'fflate';

export type DocxBlock =
  | {
      readonly kind: 'paragraph';
      readonly text: string;
      readonly bold?: boolean;
      readonly italic?: boolean;
      /** In points. */
      readonly size?: number;
      readonly heading?: 1 | 2 | 3;
    }
  | {
      readonly kind: 'image';
      readonly bytes: Uint8Array;
      readonly format: 'jpeg' | 'png';
      /** The size to show it at, in points; shrunk to fit the page if wider. */
      readonly width: number;
      readonly height: number;
    }
  | { readonly kind: 'page-break' };

export interface DocxOptions {
  readonly title?: string;
  /** Paper size in points. A4 if not given. */
  readonly page?: { readonly width: number; readonly height: number };
  /** Page margins in points. 72 (one inch) if not given. */
  readonly margin?: number;
}

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG = 'http://schemas.openxmlformats.org/package/2006/relationships';

const twips = (pt: number) => Math.round(pt * 20);
const emu = (pt: number) => Math.round(pt * 12700);

export function buildDocx(blocks: readonly DocxBlock[], options: DocxOptions = {}): Uint8Array {
  const page = options.page ?? { width: 595.28, height: 841.89 };
  const margin = options.margin ?? 72;
  const usableWidth = Math.max(36, page.width - 2 * margin);
  // A little room under each picture for the paragraph it sits in, so it never spills over.
  const usableHeight = Math.max(36, page.height - 2 * margin - 24);
  const media: Record<string, Uint8Array> = {};
  const rels: string[] = [`<Relationship Id="rIdStyles" Type="${R}/styles" Target="styles.xml"/>`];
  const body: string[] = [];
  let pictures = 0;

  for (const block of blocks) {
    if (block.kind === 'page-break') {
      body.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
      continue;
    }
    if (block.kind === 'image') {
      pictures++;
      const name = `image${pictures}.${block.format === 'jpeg' ? 'jpeg' : 'png'}`;
      const id = `rIdImage${pictures}`;
      media[`word/media/${name}`] = block.bytes;
      rels.push(`<Relationship Id="${id}" Type="${R}/image" Target="media/${name}"/>`);
      const scale = Math.min(1, usableWidth / block.width, usableHeight / block.height);
      const cx = emu(block.width * scale);
      const cy = emu(block.height * scale);
      body.push(
        `<w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">` +
          `<wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${pictures}" name="Picture ${pictures}"/>` +
          `<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>` +
          `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
          `<pic:pic><pic:nvPicPr><pic:cNvPr id="${pictures}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr>` +
          `<pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
          `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>` +
          `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>` +
          `</a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`,
      );
      continue;
    }
    const style = block.heading ? `<w:pStyle w:val="Heading${block.heading}"/>` : '';
    const props = [
      block.bold && !block.heading ? '<w:b/>' : '',
      block.italic ? '<w:i/>' : '',
      block.size && !block.heading ? `<w:sz w:val="${Math.round(block.size * 2)}"/>` : '',
    ].join('');
    body.push(
      `<w:p>${style ? `<w:pPr>${style}</w:pPr>` : ''}<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}${runText(block.text)}</w:r></w:p>`,
    );
  }

  const document =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<w:document xmlns:w="${W}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
    `xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ` +
    `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
    `xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>` +
    body.join('') +
    `<w:sectPr><w:pgSz w:w="${twips(page.width)}" w:h="${twips(page.height)}"` +
    (page.width > page.height ? ' w:orient="landscape"' : '') +
    `/><w:pgMar w:top="${twips(margin)}" w:right="${twips(margin)}" w:bottom="${twips(margin)}" ` +
    `w:left="${twips(margin)}" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>`;

  const encode = (text: string) => new TextEncoder().encode(text);
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': encode(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        `<Default Extension="jpeg" ContentType="image/jpeg"/>` +
        `<Default Extension="png" ContentType="image/png"/>` +
        `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
        `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>` +
        `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>` +
        `</Types>`,
    ),
    '_rels/.rels': encode(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
        `<Relationships xmlns="${PKG}">` +
        `<Relationship Id="rIdDocument" Type="${R}/officeDocument" Target="word/document.xml"/>` +
        `<Relationship Id="rIdCore" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>` +
        `</Relationships>`,
    ),
    'docProps/core.xml': encode(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
        `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ` +
        `xmlns:dc="http://purl.org/dc/elements/1.1/">` +
        (options.title ? `<dc:title>${escapeXml(options.title)}</dc:title>` : '') +
        `</cp:coreProperties>`,
    ),
    'word/document.xml': encode(document),
    'word/styles.xml': encode(STYLES),
    'word/_rels/document.xml.rels': encode(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
        `<Relationships xmlns="${PKG}">${rels.join('')}</Relationships>`,
    ),
    ...media,
  };
  return zipSync(files, { level: 6 });
}

/** Text as Word runs: line breaks and tabs become Word's own, other text is escaped. */
function runText(text: string): string {
  return text
    .split('\n')
    .map((line) =>
      line
        .split('\t')
        .map((part) => (part ? `<w:t xml:space="preserve">${escapeXml(part)}</w:t>` : ''))
        .join('<w:tab/>'),
    )
    .join('<w:br/>');
}

export function escapeXml(text: string): string {
  return (
    text
      // Characters XML can't hold at all.
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
  );
}

const heading = (level: number, size: number) =>
  `<w:style w:type="paragraph" w:styleId="Heading${level}"><w:name w:val="heading ${level}"/>` +
  `<w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>` +
  `<w:pPr><w:keepNext/><w:spacing w:before="${level === 1 ? 360 : 240}" w:after="120"/><w:outlineLvl w:val="${level - 1}"/></w:pPr>` +
  `<w:rPr><w:b/><w:sz w:val="${size}"/></w:rPr></w:style>`;

const STYLES =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
  `<w:styles xmlns:w="${W}">` +
  `<w:docDefaults><w:rPrDefault><w:rPr><w:sz w:val="22"/></w:rPr></w:rPrDefault>` +
  `<w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>` +
  `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>` +
  heading(1, 36) +
  heading(2, 30) +
  heading(3, 26) +
  `</w:styles>`;
