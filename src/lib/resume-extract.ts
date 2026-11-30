import "server-only";
import JSZip from "jszip";
import * as mupdf from "mupdf";
import WordExtractor from "word-extractor";

export const SUPPORTED_RESUME_EXTENSIONS = ["pdf", "doc", "docx", "txt"] as const;
export type SupportedResumeExtension = (typeof SUPPORTED_RESUME_EXTENSIONS)[number];

const SUPPORTED_SET = new Set<string>(SUPPORTED_RESUME_EXTENSIONS);

export class UnsupportedResumeFormatError extends Error {
  constructor(ext: string) {
    super(`Unsupported file format '${ext || "unknown"}'. Only .pdf, .doc, and .docx files are supported.`);
    this.name = "UnsupportedResumeFormatError";
  }
}

export function getResumeExtension(fileName: string): SupportedResumeExtension | null {
  const dotIdx = fileName.lastIndexOf(".");
  if (dotIdx <= 0 || dotIdx === fileName.length - 1) return null;
  const ext = fileName.slice(dotIdx + 1).toLowerCase();
  return SUPPORTED_SET.has(ext) ? (ext as SupportedResumeExtension) : null;
}

/**
 * Extracts pure raw text from a PDF buffer in memory using MuPDF (images ignored).
 */
export function extractPdfText(buffer: Buffer): string {
  const doc = mupdf.Document.openDocument(buffer, "application/pdf");
  const pagesText: string[] = [];

  try {
    const pageCount = doc.countPages();
    for (let i = 0; i < pageCount; i++) {
      const page = doc.loadPage(i);
      try {
        const stext = page.toStructuredText("preserve-images=no");
        try {
          const txt = stext.asText().replace(/\r\n/g, "\n").trim();
          if (txt) pagesText.push(txt);
        } finally {
          stext.destroy();
        }
      } finally {
        page.destroy();
      }
    }
  } finally {
    doc.destroy();
  }

  return pagesText.join("\n\n").trim();
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(Number(num)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)));
}

function extractParagraphText(paragraphXml: string): string {
  let out = "";
  const tokenRe =
    /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab(?:\s[^>]*)?(?:\/>|><\/w:tab>)|<w:(?:br|cr)(?:\s[^>]*)?(?:\/>|><\/w:(?:br|cr)>)/g;

  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(paragraphXml)) !== null) {
    if (match[1] !== undefined) {
      out += decodeXmlEntities(match[1]);
    } else if (match[0].startsWith("<w:tab")) {
      out += "\t";
    } else {
      out += "\n";
    }
  }
  return out;
}

/**
 * Extracts top-level balanced XML elements (e.g. <w:tbl>...</w:tbl>) while returning
 * the XML with those elements stripped out. Safe with nested elements.
 */
function splitTopLevelElements(xml: string, tagName: string): { elements: string[]; rest: string } {
  const elements: string[] = [];
  let rest = "";
  const tagRe = new RegExp(`<(\\/?)${tagName}(?=[\\s>/])[^>]*>`, "g");

  let depth = 0;
  let elemStart = -1;
  let lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = tagRe.exec(xml)) !== null) {
    const isClosing = match[1] === "/";
    const isSelfClosing = match[0].endsWith("/>");

    if (isSelfClosing) continue;

    if (!isClosing) {
      if (depth === 0) {
        rest += xml.slice(lastIndex, match.index);
        elemStart = match.index;
      }
      depth++;
    } else if (depth > 0) {
      depth--;
      if (depth === 0 && elemStart >= 0) {
        const end = match.index + match[0].length;
        elements.push(xml.slice(elemStart, end));
        lastIndex = end;
        elemStart = -1;
      }
    }
  }

  rest += xml.slice(lastIndex);
  return { elements, rest };
}

/**
 * Extracts pure raw text (paragraphs + table rows separated by " | ") from a .docx buffer in memory.
 */
export async function extractDocxText(buffer: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const docFile = zip.file("word/document.xml");
  if (!docFile) {
    throw new Error("Invalid DOCX archive: missing word/document.xml");
  }

  const xml = await docFile.async("string");
  const bodyMatch = xml.match(/<w:body(?:\s[^>]*)?>([\s\S]*)<\/w:body>/);
  const bodyXml = bodyMatch ? bodyMatch[1] : xml;

  const { elements: tables, rest: nonTableXml } = splitTopLevelElements(bodyXml, "w:tbl");
  const lines: string[] = [];

  // Paragraphs
  for (const pMatch of nonTableXml.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)) {
    const txt = extractParagraphText(pMatch[0]).trim();
    if (txt) lines.push(txt);
  }

  // Tables
  for (const tableXml of tables) {
    const { elements: rows } = splitTopLevelElements(tableXml, "w:tr");
    for (const rowXml of rows) {
      const { elements: cells } = splitTopLevelElements(rowXml, "w:tc");
      const cellTexts: string[] = [];
      for (const cellXml of cells) {
        const paras: string[] = [];
        for (const pMatch of cellXml.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)) {
          paras.push(extractParagraphText(pMatch[0]));
        }
        const cellTxt = paras.join("\n").trim();
        if (cellTxt) cellTexts.push(cellTxt);
      }
      const rowText = cellTexts.join(" | ");
      if (rowText) lines.push(rowText);
    }
  }

  return lines.join("\n").trim();
}

function extractPrintableFallback(buffer: Buffer): string {
  const latin1 = buffer.toString("latin1");
  const matches = latin1.match(/[\x20-\x7E\r\n\t]{4,}/g) ?? [];
  return matches
    .map((s) => s.trim())
    .filter(Boolean)
    .join("\n")
    .trim();
}

/**
 * Extracts pure raw text from a legacy .doc buffer in memory without writing to disk.
 * Falls back to printable ASCII text extraction if binary OLE2 parsing fails.
 */
export async function extractDocText(buffer: Buffer): Promise<string> {
  // Some .doc files are actually OOXML (.docx) renamed with a .doc extension (ZIP magic bytes "PK").
  if (buffer.length >= 2 && buffer[0] === 0x50 && buffer[1] === 0x4b) {
    try {
      const text = await extractDocxText(buffer);
      if (text) return text;
    } catch {
      // Fall through to legacy .doc parser
    }
  }

  try {
    const extractor = new WordExtractor();
    const doc = await extractor.extract(buffer);
    const sections = [
      doc.getHeaders({ includeFooters: false }),
      doc.getBody(),
      doc.getFooters(),
    ]
      .map((s) => (s ?? "").replace(/\r\n/g, "\n").trim())
      .filter(Boolean);

    const combined = sections.join("\n").trim();
    if (combined) return combined;
  } catch {
    // Fall through to printable-text fallback
  }

  return extractPrintableFallback(buffer);
}

/**
 * Extracts pure raw text from an in-memory .pdf, .docx, or .doc buffer.
 * Never writes files to disk and performs no timing calculations.
 */
export async function extractResumeText(buffer: Buffer, fileName: string): Promise<string> {
  const ext = getResumeExtension(fileName);
  if (!ext) {
    const rawExt = fileName.includes(".") ? `.${fileName.split(".").pop()!.toLowerCase()}` : "";
    throw new UnsupportedResumeFormatError(rawExt);
  }

  if (ext === "txt") return buffer.toString("utf-8").trim();
  if (ext === "pdf") return extractPdfText(buffer);
  if (ext === "docx") return extractDocxText(buffer);
  return extractDocText(buffer);
}
