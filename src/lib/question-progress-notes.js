import {
  loadQuestionProgress,
  mergeQuestionProgress,
  normalizeQuestionProgress,
  questionProgressStorageKey,
} from "./question-bank.js";
import {
  mergeQuestionNotes,
  normalizeQuestionNotes,
} from "./question-notes.js";
import {
  mergeLastQuestion,
  normalizeLastQuestion,
} from "./question-resume.js";

export function normalizeQuestionProgressWithNotes(value) {
  const progress = normalizeQuestionProgress(value);
  const notes = normalizeQuestionNotes(value?.notes);
  const lastQuestion = normalizeLastQuestion(value?.lastQuestion);
  return {
    ...progress,
    ...(notes.length ? { notes } : {}),
    ...(lastQuestion ? { lastQuestion } : {}),
  };
}

export function mergeQuestionProgressWithNotes(remoteValue, localValue) {
  const progress = mergeQuestionProgress(remoteValue, localValue);
  const notes = mergeQuestionNotes(remoteValue?.notes, localValue?.notes);
  const lastQuestion = mergeLastQuestion(
    remoteValue?.lastQuestion,
    localValue?.lastQuestion,
  );
  return {
    ...progress,
    ...(notes.length ? { notes } : {}),
    ...(lastQuestion ? { lastQuestion } : {}),
  };
}

export function loadQuestionProgressWithNotes(userId) {
  const progress = loadQuestionProgress(userId);
  try {
    const stored = localStorage.getItem(questionProgressStorageKey(userId));
    if (!stored) return progress;
    return normalizeQuestionProgressWithNotes(JSON.parse(stored));
  } catch {
    return progress;
  }
}
