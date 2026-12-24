const QUESTION_FILTER_PRESET_LIMIT = 20;
const QUESTION_FILTER_FIELDS = [
  "discipline",
  "board",
  "topic",
  "examYear",
  "difficulty",
  "originFilter",
  "questionSearch",
  "sortBy",
];

export const questionFilterPresetsStorageKey = (userId) =>
  "er-question-filter-presets:" + (userId || "visitor");

export const normalizeQuestionFilterPresets = (value) => {
  if (!Array.isArray(value)) return [];
  const presets = [];
  const ids = new Set();
  const names = new Set();

  for (const candidate of value) {
    if (
      !candidate ||
      typeof candidate !== "object" ||
      Array.isArray(candidate)
    ) {
      continue;
    }
    const id = typeof candidate.id === "string" ? candidate.id.trim() : "";
    const name =
      typeof candidate.name === "string"
        ? candidate.name.trim().slice(0, 40)
        : "";
    if (!id || id.length > 100 || !name) continue;
    const normalizedName = name.toLocaleLowerCase("pt-BR");
    if (ids.has(id) || names.has(normalizedName)) continue;

    const sourceFilters =
      candidate.filters &&
      typeof candidate.filters === "object" &&
      !Array.isArray(candidate.filters)
        ? candidate.filters
        : {};
    const filters = Object.fromEntries(
      QUESTION_FILTER_FIELDS.map((field) => [
        field,
        typeof sourceFilters[field] === "string"
          ? sourceFilters[field].slice(0, 120)
          : "",
      ]),
    );

    ids.add(id);
    names.add(normalizedName);
    presets.push({ id, name, filters });
  }

  return presets.slice(-QUESTION_FILTER_PRESET_LIMIT);
};

export const mergeQuestionFilterPresets = (remoteValue, localValue) => {
  const merged = new Map();
  for (const preset of [
    ...normalizeQuestionFilterPresets(remoteValue),
    ...normalizeQuestionFilterPresets(localValue),
  ]) {
    merged.set(preset.id, preset);
  }
  return normalizeQuestionFilterPresets([...merged.values()]);
};

export const loadQuestionFilterPresets = (userId) => {
  try {
    if (typeof localStorage === "undefined") return [];
    const stored = localStorage.getItem(
      questionFilterPresetsStorageKey(userId),
    );
    return normalizeQuestionFilterPresets(stored ? JSON.parse(stored) : null);
  } catch {
    return [];
  }
};
