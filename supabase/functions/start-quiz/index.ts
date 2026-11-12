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
    if (typeof body.quizId !== "string") return errorResponse("quizId is required.");
    const { user, admin } = context;
    const { data: quiz, error: quizError } = await admin.from("quizzes")
      .select("id,user_id,status")
      .eq("id", body.quizId)
      .eq("user_id", user.id)
      .eq("status", "ready")
      .single();
    if (quizError || !quiz) return errorResponse("Quiz not found.", 404);

    const { data: questions, error: questionError } = await admin.from("quiz_questions")
      .select("id,prompt,options,topic,question_type")
      .eq("quiz_id", quiz.id)
      .eq("user_id", user.id)
      .order("created_at");
    if (questionError) throw new Error(`Could not load quiz questions: ${questionError.message}`);
    if (!questions?.length) return errorResponse("This quiz has no questions.", 409);

    const { data: attempt, error: attemptError } = await admin.from("quiz_attempts")
      .insert({ quiz_id: quiz.id, user_id: user.id, status: "in_progress", max_score: questions.length })
      .select("id")
      .single();
    if (attemptError || !attempt) throw new Error(`Could not start quiz: ${attemptError?.message || "unknown error"}`);

    return jsonResponse({
      attemptId: attempt.id,
      questions: questions.map((question) => ({
        id: question.id,
        prompt: question.prompt,
        options: question.options,
        topic: question.topic,
        questionType: question.question_type,
      })),
    });
  } catch (error) {
    console.error("start-quiz failed:", error);
    return errorResponse(errorMessage(error, "Could not start quiz."), 422);
  }
});
