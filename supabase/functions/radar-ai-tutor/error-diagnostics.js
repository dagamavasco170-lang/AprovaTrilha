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
  if (typeof value !== "string") {
    return undefined;
  }

  if (SAFE_ERROR_CODES.has(value)) {
    return value;
  }

  if (/^[0-9A-Z]{5}$/.test(value) || /^PGRST[0-9]{3}$/.test(value)) {
    return value;
  }

  return undefined;
}

function getSafeHttpStatus(value) {
  if (!Number.isInteger(value)) {
    return undefined;
  }

  if (value < 400 || value > 599) {
    return undefined;
  }

  return value;
}

/**
 * Return allowlisted diagnostic metadata only. Exception messages and stacks
 * are deliberately omitted because dependencies may include user content.
 */
export function summarizeTutorError(error) {
  let record = {};
  if (error !== null && typeof error === "object") {
    record = error;
  }

  let name = "UnknownError";
  if (SAFE_ERROR_NAMES.has(record.name)) {
    name = record.name;
  }

  const code = getSafeErrorCode(record.code);
  let status = getSafeHttpStatus(record.status);
  if (status === undefined) {
    status = getSafeHttpStatus(record.statusCode);
  }

  /** @type {{ name: string, code?: string, status?: number }} */
  const diagnostic = { name };

  if (code !== undefined) {
    diagnostic.code = code;
  }

  if (status !== undefined) {
    diagnostic.status = status;
  }

  return diagnostic;
}
