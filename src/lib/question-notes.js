export const MAX_QUESTION_NOTES = 500;
export const MAX_QUESTION_NOTE_LENGTH = 2000;

const normalizeQuestionNote = (value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  if (typeof value.questionId !== "string" || typeof value.text !== "string") {
    return null;
  }

  const questionId = value.questionId.trim();
  if (!questionId || questionId.length > 128) return null;

  if (typeof value.updatedAt !== "string") return null;
  const timestamp = Date.parse(value.updatedAt);
  if (!Number.isFinite(timestamp)) return null;

  return {
    questionId,
    text: value.text.slice(0, MAX_QUESTION_NOTE_LENGTH),
    updatedAt: new Date(timestamp).toISOString(),
  };
};

export function normalizeQuestionNotes(value) {
  if (!Array.isArray(value)) return [];

  const notesByQuestion = new Map();
  for (const candidate of value) {
    const note = normalizeQuestionNote(candidate);
    if (!note) continue;

    const previous = notesByQuestion.get(note.questionId);
    if (
      !previous ||
      Date.parse(note.updatedAt) >= Date.parse(previous.updatedAt)
    ) {
      notesByQuestion.set(note.questionId, note);
    }
  }

  return [...notesByQuestion.values()]
    .sort(
      (a, b) =>
        Date.parse(a.updatedAt) - Date.parse(b.updatedAt) ||
        a.questionId.localeCompare(b.questionId, "en"),
    )
    .slice(-MAX_QUESTION_NOTES);
}

export function mergeQuestionNotes(remoteValue, localValue) {
  const notesByQuestion = new Map();

  for (const note of normalizeQuestionNotes(remoteValue)) {
    notesByQuestion.set(note.questionId, note);
  }

  for (const note of normalizeQuestionNotes(localValue)) {
    const previous = notesByQuestion.get(note.questionId);
    if (
      !previous ||
      Date.parse(note.updatedAt) >= Date.parse(previous.updatedAt)
    ) {
      notesByQuestion.set(note.questionId, note);
    }
  }

  return normalizeQuestionNotes([...notesByQuestion.values()]);
}
