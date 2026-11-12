import { errorMessage, errorResponse, getUserContext, jsonResponse, parseJson, corsHeaders } from "../_shared/http.ts";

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
    const body = await parseJson(request);
    if (typeof body.attemptId !== "string" || !Array.isArray(body.answers)) {
      return errorResponse("attemptId and answers are required.");
    }
    if (body.answers.some((answer) => typeof answer.questionId !== "string"
      || (answer.selectedIndex !== undefined && !Number.isInteger(answer.selectedIndex))
      || (answer.answerText !== undefined && typeof answer.answerText !== "string")
      || (!Number.isInteger(answer.selectedIndex) && !answer.answerText?.trim()))) {
      return errorResponse("Each answer must contain a questionId and a valid response.");
    }

    const { data, error } = await context.admin.rpc("paldo_submit_quiz", {
      p_user_id: context.user.id,
      p_attempt_id: body.attemptId,
      p_answers: body.answers,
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
