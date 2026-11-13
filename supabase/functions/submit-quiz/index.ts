import { errorMessage, errorResponse, getUserContext, jsonResponse, parseJson, corsHeaders } from "../_shared/http.ts";

type SubmittedAnswer = {
  questionId: string;
  selectedIndex?: number;
  answerText?: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSubmittedAnswer(value: unknown): value is SubmittedAnswer {
  if (!isRecord(value) || typeof value.questionId !== "string") return false;

  const { selectedIndex, answerText } = value;
  if (selectedIndex !== undefined && (typeof selectedIndex !== "number" || !Number.isInteger(selectedIndex))) {
    return false;
  }
  if (answerText !== undefined && typeof answerText !== "string") return false;
  return typeof selectedIndex === "number" || (typeof answerText === "string" && Boolean(answerText.trim()));
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: { ...corsHeaders } });
  if (request.method !== "POST") return errorResponse("Method not allowed.", 405);

  let context;
  try {
    context = await getUserContext(request);
  } catch (error) {
    return errorResponse(errorMessage(error, "Authentication failed."), 401);
  }

  try {
    const body: unknown = await parseJson(request);
    if (!isRecord(body) || typeof body.attemptId !== "string") {
      return errorResponse("attemptId and answers are required.");
    }
    const answerValues = body.answers;
    if (!Array.isArray(answerValues)) {
      return errorResponse("attemptId and answers are required.");
    }

    const answers = answerValues.filter(isSubmittedAnswer);
    if (answers.length !== answerValues.length) {
      return errorResponse("Each answer must contain a questionId and a valid response.");
    }

    const { data, error } = await context.admin.rpc("paldo_submit_quiz", {
      p_user_id: context.user.id,
      p_attempt_id: body.attemptId,
      p_answers: answers,
    });
    if (error) {
      console.error("Quiz submission rejected:", error.message);
      return errorResponse(error.message, 422);
    }
    return jsonResponse(data);
  } catch (error) {
    console.error("submit-quiz failed:", error);
    return errorResponse(errorMessage(error, "Could not submit quiz."), 422);
  }
});
