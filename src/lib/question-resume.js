export function normalizeLastQuestion(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  if (
    typeof value.questionId !== "string" ||
    typeof value.updatedAt !== "string"
  ) {
    return null;
  }

  const questionId = value.questionId.trim();
  if (!questionId || questionId.length > 128) return null;

  const timestamp = Date.parse(value.updatedAt);
  if (!Number.isFinite(timestamp)) return null;

  return {
    questionId,
    updatedAt: new Date(timestamp).toISOString(),
  };
}

export function mergeLastQuestion(remoteValue, localValue) {
  const remote = normalizeLastQuestion(remoteValue);
  const local = normalizeLastQuestion(localValue);
  if (!remote) return local;
  if (!local) return remote;

  const timestampDifference =
    Date.parse(local.updatedAt) - Date.parse(remote.updatedAt);
  if (timestampDifference > 0) return local;
  if (timestampDifference < 0) return remote;
  if (local.questionId === remote.questionId) return local;

  return local.questionId.localeCompare(remote.questionId, "en") > 0
    ? local
    : remote;
}
