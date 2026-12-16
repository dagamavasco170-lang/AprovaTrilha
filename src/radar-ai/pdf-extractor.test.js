import {
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  truncateSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { extractKnowledgePdf } from "./pdf-extractor.js";

function createPdfFile(contents = "%PDF-test") {
  const directory = mkdtempSync(join(tmpdir(), "editalradar-pdf-test-"));
  const path = join(directory, "source.pdf");
  writeFileSync(path, contents);
  return {
    path,
    cleanup: () => rmSync(directory, { recursive: true, force: true }),
  };
}

function fakeExec(outputs = {}) {
  return (command) =>
    outputs[command] ??
    (command === "pdfinfo"
      ? "Pages: 2\n"
      : "Page one text\fPage two text\f");
}

describe("Radar AI PDF text extractor", () => {
  it("extracts normalized text into page-indexed records from a private snapshot", () => {
    const pdf = createPdfFile();
    try {
      const result = extractKnowledgePdf(pdf.path, {
        execFile: (command, args) => {
          expect(args[0]).not.toBe(pdf.path);
          return command === "pdfinfo"
            ? "Pages: 2\n"
            : "Page one text\fPage two text\f";
        },
      });
      if (!result.extracted) throw new Error(JSON.stringify(result));
      expect(result.extracted).toBe(true);
      expect(result.pages).toEqual([
        { page: 1, text: "Page one text" },
        { page: 2, text: "Page two text" },
      ]);
      expect(result.stats.pageCount).toBe(2);
    } finally {
      pdf.cleanup();
    }
  });

  it("requires a path", () => {
    expect(extractKnowledgePdf("").extracted).toBe(false);
  });

  it("rejects files that are not PDFs", () => {
    const pdf = createPdfFile("TEXT!");
    try {
      const result = extractKnowledgePdf(pdf.path);
      expect(result.errors).toContain("File does not have a PDF signature.");
    } finally {
      pdf.cleanup();
    }
  });

  it("closes the opened file when header reading fails", () => {
    const pdf = createPdfFile();
    let descriptor;
    try {
      const result = extractKnowledgePdf(pdf.path, {
        open: (path, flags) => {
          descriptor = openSync(path, flags);
          return descriptor;
        },
        read: () => {
          throw new Error("read failed");
        },
      });
      expect(result.extracted).toBe(false);
      expect(result.errors[0]).toContain("PDF signature check failed");
      expect(() => readFileSync(descriptor)).toThrow();
    } finally {
      pdf.cleanup();
    }
  });

  it("enforces byte and page limits before text extraction", () => {
    const largePdf = createPdfFile();
    try {
      truncateSync(largePdf.path, 40 * 1024 * 1024);
      const large = extractKnowledgePdf(largePdf.path);
      expect(large.errors[0]).toMatch(/size/);

      const tooManyPages = createPdfFile();
      try {
        const tooMany = extractKnowledgePdf(tooManyPages.path, {
          execFile: fakeExec({ pdfinfo: "Pages: 301\n" }),
        });
        expect(tooMany.errors[0]).toMatch(/page count/);
      } finally {
        tooManyPages.cleanup();
      }
    } finally {
      largePdf.cleanup();
    }
  });

  it("uses bytes from the opened descriptor only", () => {
    const originalPath = "/input/replaced.pdf";
    const originalBytes = Buffer.from("%PDF-original");
    let pathReplacedAfterOpen = false;
    let openCount = 0;
    let snapshotPath;
    let snapshotContents;

    const result = extractKnowledgePdf(originalPath, {
      open: (path) => {
        expect(path).toBe(originalPath);
        openCount += 1;
        pathReplacedAfterOpen = true;
        return 42;
      },
      fstat: () => ({
        size: originalBytes.length,
        isFile: () => true,
        mtimeMs: 1,
      }),
      read: (_descriptor, buffer, offset, length, position) => {
        const bytes = originalBytes.subarray(position, position + length);
        bytes.copy(buffer, offset);
        return bytes.length;
      },
      close: () => {},
      writeSnapshot: (path, contents, options) => {
        snapshotPath = path;
        snapshotContents = Buffer.from(contents);
        expect(options).toEqual({ flag: "wx", mode: 0o600 });
      },
      execFile: (command, args) => {
        expect(pathReplacedAfterOpen).toBe(true);
        const inputPath = command === "pdfinfo" ? args[0] : args[3];
        expect(inputPath).toBe(snapshotPath);
        expect(inputPath).not.toBe(originalPath);
        expect(snapshotContents.toString("utf8")).toBe("%PDF-original");
        return command === "pdfinfo"
          ? "Pages: 1\\n"
          : "Original file text";
      },
    });

    expect(openCount).toBe(1);
    if (!result.extracted) throw new Error(JSON.stringify(result));
    expect(result.extracted).toBe(true);
    expect(result.pages).toEqual([{ page: 1, text: "Original file text" }]);
  });

  it("reports PDFs without selectable text and does not claim OCR", () => {
    const pdf = createPdfFile();
    try {
      const result = extractKnowledgePdf(pdf.path, {
        execFile: fakeExec({ pdftotext: "\f\f" }),
      });
      expect(result.extracted).toBe(false);
      expect(result.errors).toContain(
        "PDF contains no extractable text; OCR is not included in this stage.",
      );
    } finally {
      pdf.cleanup();
    }
  });

  it("returns safe extraction errors when pdftotext fails", () => {
    const pdf = createPdfFile();
    try {
      const result = extractKnowledgePdf(pdf.path, {
        execFile: (command) =>
          command === "pdfinfo"
            ? "Pages: 1\n"
            : (() => {
                throw new Error("tool unavailable");
              })(),
      });
      expect(result.extracted).toBe(false);
      expect(result.errors[0]).toContain("PDF text extraction failed");
    } finally {
      pdf.cleanup();
    }
  });
});
