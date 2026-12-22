const REDACTION_PATTERNS = [
  [/\bBearer\s+[^\s"'\x60]+/gi, "Bearer [redacted]"],
  [/\bAIza[0-9A-Za-z_-]{20,}\b/g, "[redacted-google-key]"],
  [/\bsb_(?:secret|publishable)_[A-Za-z0-9_-]+\b/gi, "[redacted-supabase-key]"],
  [/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[redacted-jwt]"],
  [/(https?:\/\/)[^/@\s]+:[^/@\s]+@/gi, "$1[redacted]@"],
  [
    new RegExp(
      [
        String.raw`(\b[A-Za-z0-9_-]*(?:api[_-]?key|access[_-]?token|`,
        String.raw`refresh[_-]?token|password|secret)`,
        String.raw`[A-Za-z0-9_-]*\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;]+)`,
      ].join(""),
      "gi",
    ),
    "$1[redacted]",
  ],
  [
    /[?&](?:key|token|secret|password|apikey)=([^&\s]+)/gi,
    "[redacted-query-param]",
  ],
  [
    new RegExp(
      [
        String.raw`\b[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-`,
        String.raw`[89ab][0-9a-f]{3}-[0-9a-f]{12}\b`,
      ].join(""),
      "gi",
    ),
    "[redacted-id]",
  ],
];

function sanitizeDiagnosticText(value, maxLength) {
  let result = [...String(value ?? "")]
    .map((character) => {
      const codePoint = character.codePointAt(0) ?? 0;
      return codePoint < 0x20 || (codePoint >= 0x7f && codePoint <= 0x9f)
        ? " "
        : character;
    })
    .join("");
  for (const [pattern, replacement] of REDACTION_PATTERNS) {
    result = result.replace(pattern, replacement);
  }
  return result.slice(0, maxLength);
}

/** Return bounded, redacted error metadata safe for internal function logs. */
export function summarizeTutorError(error) {
  const record = error && typeof error === "object" ? error : {};
  const name =
    typeof record.name === "string" && record.name.trim()
      ? record.name
      : "UnknownError";
  const message =
    typeof record.message === "string"
      ? record.message
      : typeof error === "string"
        ? error
        : "Unhandled non-Error failure";

  return {
    name:
      sanitizeDiagnosticText(name, 80).replace(/[^A-Za-z0-9_.-]/g, "") ||
      "UnknownError",
    message:
      sanitizeDiagnosticText(message, 500) || "No error message provided",
  };
}
