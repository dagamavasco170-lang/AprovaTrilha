export const MAX_OFFICIAL_PDF_BYTES = 50 * 1024 * 1024;

/**
 * Hash a locally selected PDF without uploading or persisting its contents.
 * The header check prevents arbitrary files renamed with a .pdf extension.
 */
export async function sha256PdfFile(file) {
  if (!file || typeof file.arrayBuffer !== "function") {
    throw new TypeError("Selecione um arquivo PDF para calcular o SHA-256.");
  }

  const fileName = String(file.name || "");
  if (
    !fileName.toLowerCase().endsWith(".pdf") &&
    file.type !== "application/pdf"
  ) {
    throw new Error("O arquivo selecionado não é um PDF.");
  }

  const size = Number(file.size);
  if (!Number.isSafeInteger(size) || size < 5) {
    throw new Error("O PDF está vazio ou possui tamanho inválido.");
  }
  if (size > MAX_OFFICIAL_PDF_BYTES) {
    throw new Error("O PDF excede o limite de 50 MB para conferência local.");
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength !== size) {
    throw new Error("Não foi possível ler o arquivo PDF integralmente.");
  }
  if (new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") {
    throw new Error(
      "O arquivo não contém o cabeçalho de um documento PDF válido.",
    );
  }

  if (!globalThis.crypto?.subtle) {
    throw new Error("Este navegador não oferece SHA-256 local por Web Crypto.");
  }
  const digest = await globalThis.crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
