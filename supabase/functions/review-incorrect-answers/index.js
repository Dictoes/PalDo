import { errorMessage, errorResponse, getUserContext, jsonResponse, corsHeaders } from "../_shared/http.js";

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
    const { user, admin } = context;
    const { data: answers, error: answersError } = await admin.from("quiz_attempt_answers")
      .select("attempt_id,question_id,selected_index,selected_text,created_at")
      .eq("user_id", user.id)
      .eq("is_correct", false)
      .order("created_at", { ascending: false })
      .limit(100);
    if (answersError) throw new Error(`Could not load review history: ${answersError.message}`);
    if (!answers?.length) return jsonResponse([]);

    const questionIds = [...new Set(answers.map((answer) => answer.question_id))];
    const { data: questions, error: questionsError } = await admin.from("quiz_questions")
      .select("id,quiz_id,prompt,options,explanation,topic,material_id")
      .in("id", questionIds)
      .eq("user_id", user.id);
    if (questionsError) throw new Error(`Could not load reviewed questions: ${questionsError.message}`);

    const { data: keys, error: keysError } = await admin.from("quiz_answer_keys")
      .select("question_id,correct_index,accepted_answers")
      .in("question_id", questionIds);
    if (keysError) throw new Error(`Could not load answer explanations: ${keysError.message}`);

    const questionById = new Map((questions || []).map((question) => [question.id, question]));
    const keyByQuestion = new Map((keys || []).map((key) => [key.question_id, key]));
    const items = answers.flatMap((answer) => {
      const question = questionById.get(answer.question_id);
      const answerKey = keyByQuestion.get(answer.question_id);
      if (!question || !answerKey) return [];
      const options = Array.isArray(question.options) ? question.options : [];
      const correctIndex = answerKey.correct_index;
      const correctAnswer = Number.isInteger(correctIndex)
        ? options[correctIndex]
        : (answerKey.accepted_answers || []).join("\n");
      return [{
        questionId: question.id,
        quizId: question.quiz_id,
        prompt: question.prompt,
        selectedAnswer: Number.isInteger(answer.selected_index)
          ? options[answer.selected_index] || "No answer"
          : answer.selected_text || "No answer",
        correctAnswer,
        explanation: question.explanation,
        topic: question.topic,
      }];
    });
    return jsonResponse(items);
  } catch (error) {
    console.error("review-incorrect-answers failed:", error);
    return errorResponse(errorMessage(error, "Could not load review history."), 500);
  }
});
