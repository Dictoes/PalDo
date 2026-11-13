import { corsHeaders, errorMessage, errorResponse, getUserContext, jsonResponse, parseJson } from "../_shared/http.ts";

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
    if (!body || typeof body.quizId !== "string"
      || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.quizId)) {
      return errorResponse("A valid quizId is required.");
    }

    const { data: deleted, error } = await context.admin.rpc("paldo_delete_quiz", {
      p_user_id: context.user.id,
      p_quiz_id: body.quizId,
    });
    if (error) throw new Error(`Could not delete quiz: ${error.message}`);
    if (!deleted) return errorResponse("Quiz not found.", 404);

    return jsonResponse({ deleted: true });
  } catch (error) {
    console.error("delete-quiz failed:", error);
    return errorResponse(errorMessage(error, "Could not delete quiz."), 422);
  }
});
