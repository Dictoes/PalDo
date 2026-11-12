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
    if (typeof body.recommendationId !== "string" || !["accept", "dismiss"].includes(body.action)) {
      return errorResponse("recommendationId and a valid action are required.");
    }
    const { data, error } = await context.admin.rpc("paldo_recommendation_action", {
      p_user_id: context.user.id,
      p_recommendation_id: body.recommendationId,
      p_action: body.action,
    });
    if (error) return errorResponse(error.message, 422);
    return jsonResponse(data);
  } catch (error) {
    console.error("recommendation-action failed:", error);
    return errorResponse(errorMessage(error, "Could not update recommendation."), 422);
  }
});
