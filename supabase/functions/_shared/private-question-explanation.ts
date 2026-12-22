type SupabaseError = { code?: string };

function isMissingPrivateExplanationTable(error: SupabaseError): boolean {
  return error.code === "PGRST205" || error.code === "42P01";
}

export async function loadPrivateQuestionExplanation(
  service: any,
  questionId: number,
): Promise<string | null> {
  if (!Number.isSafeInteger(questionId) || questionId <= 0) {
    throw new RangeError("questionId must be a positive safe integer");
  }

  const { data, error } = await service
    .from("study_question_explanations")
    .select("explanation")
    .eq("question_id", questionId)
    .maybeSingle();

  if (error) {
    if (isMissingPrivateExplanationTable(error)) return null;
    throw error;
  }

  return typeof data?.explanation === "string"
    ? data.explanation
    : null;
}

export async function loadPrivateQuestionExplanations(
  service: any,
  questionIds: number[],
): Promise<Map<number, string>> {
  const ids = [
    ...new Set(
      questionIds.filter((id) => Number.isSafeInteger(id) && id > 0),
    ),
  ];
  if (!ids.length) return new Map();

  const { data, error } = await service
    .from("study_question_explanations")
    .select("question_id,explanation")
    .in("question_id", ids);

  if (error) {
    if (isMissingPrivateExplanationTable(error)) return new Map();
    throw error;
  }

  const explanations = new Map<number, string>();
  for (const row of data || []) {
    const questionId = Number(row.question_id);
    if (
      Number.isSafeInteger(questionId) &&
      typeof row.explanation === "string"
    ) {
      explanations.set(questionId, row.explanation);
    }
  }
  return explanations;
}
