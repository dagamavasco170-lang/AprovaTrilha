const SAFE_ERROR_NAMES = new Set([
  "AbortError",
  "AggregateError",
  "AuthApiError",
  "AuthRetryableFetchError",
  "DOMException",
  "Error",
  "FetchError",
  "FunctionsFetchError",
  "FunctionsHttpError",
  "FunctionsRelayError",
  "PostgrestError",
  "RangeError",
  "ReferenceError",
  "SyntaxError",
  "TimeoutError",
  "TypeError",
  "URIError",
]);

const SAFE_ERROR_CODES = new Set([
  "EAI_AGAIN",
  "ECONNRESET",
  "ENETUNREACH",
  "ENOTFOUND",
  "ETIMEDOUT",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
]);

function getSafeErrorCode(value) {
  if (typeof value !== "string") return undefined;
  if (SAFE_ERROR_CODES.has(value)) return value;
  if (/^[0-9A-Z]{5}$/.test(value)) return value;
  if (/^PGRST[0-9]{3}$/.test(value)) return value;
  return undefined;
}

/**
 * Return allowlisted diagnostic metadata only. Exception messages and stacks
 * are deliberately omitted because dependencies may include user content.
 */
export function summarizeTutorError(error) {
  const record = error && typeof error === "object" ? error : {};
  const name = SAFE_ERROR_NAMES.has(record.name)
    ? record.name
    : "UnknownError";
  const code = getSafeErrorCode(record.code);
  const status =
    Number.isInteger(record.status) &&
    record.status >= 400 &&
    record.status <= 599
      ? record.status
      : Number.isInteger(record.statusCode) &&
          record.statusCode >= 400 &&
          record.statusCode <= 599
        ? record.statusCode
        : undefined;

  return {
    name,
    ...(code ? { code } : {}),
    ...(status ? { status } : {}),
  };
}
