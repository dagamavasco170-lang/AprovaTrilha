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

export function normalizeQuestionProgressWithNotes(value) {
  const progress = normalizeQuestionProgress(value);
  const notes = normalizeQuestionNotes(value?.notes);
  return {
    ...progress,
    ...(notes.length ? { notes } : {}),
  };
}

export function mergeQuestionProgressWithNotes(remoteValue, localValue) {
  const progress = mergeQuestionProgress(remoteValue, localValue);
  const notes = mergeQuestionNotes(remoteValue?.notes, localValue?.notes);
  return {
    ...progress,
    ...(notes.length ? { notes } : {}),
  };
}

export function loadQuestionProgressWithNotes(userId) {
  const progress = loadQuestionProgress(userId);
  try {
    const stored = localStorage.getItem(questionProgressStorageKey(userId));
    if (!stored) return progress;
    const notes = normalizeQuestionNotes(JSON.parse(stored)?.notes);
    return {
      ...progress,
      ...(notes.length ? { notes } : {}),
    };
  } catch {
    return progress;
  }
}
