import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  MAX_OFFICIAL_PDF_BYTES,
  sha256PdfFile,
} from "./official-pdf-evidence.js";

function fakeFile(content, name = "documento.pdf", type = "application/pdf") {
  const bytes = new TextEncoder().encode(content);
  return {
    name,
    type,
    size: bytes.byteLength,
    arrayBuffer: async () =>
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  };
}

describe("sha256PdfFile", () => {
  it("calcula o SHA-256 dos bytes exatos do PDF", async () => {
    const content = "%PDF-1.7\nfixture PDF bytes\n%%EOF";
    const expected = createHash("sha256").update(content).digest("hex");

    await expect(sha256PdfFile(fakeFile(content))).resolves.toBe(expected);
  });

  it("rejeita arquivos que não são identificados como PDF", async () => {
    await expect(
      sha256PdfFile(fakeFile("plain text", "notas.txt", "text/plain")),
    ).rejects.toThrow("não é um PDF");
  });

  it("rejeita conteúdo que não possui cabeçalho PDF mesmo com extensão .pdf", async () => {
    await expect(
      sha256PdfFile(fakeFile("texto comum", "documento.pdf")),
    ).rejects.toThrow("cabeçalho de um documento PDF válido");
  });

  it("rejeita arquivos maiores que o limite antes de ler seus bytes", async () => {
    const file = {
      name: "grande.pdf",
      type: "application/pdf",
      size: MAX_OFFICIAL_PDF_BYTES + 1,
      arrayBuffer: async () => {
        throw new Error("não deveria ler um arquivo acima do limite");
      },
    };

    await expect(sha256PdfFile(file)).rejects.toThrow(
      "excede o limite de 50 MB",
    );
  });

  it("rejeita arquivos sem tamanho útil", async () => {
    await expect(sha256PdfFile(fakeFile("", "vazio.pdf"))).rejects.toThrow(
      "tamanho inválido",
    );
  });

  it("rejeita objetos sem a API de leitura de arquivos", async () => {
    await expect(sha256PdfFile({ name: "documento.pdf" })).rejects.toThrow(
      "Selecione um arquivo PDF",
    );
  });
});
