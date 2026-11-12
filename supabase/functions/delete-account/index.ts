import { corsHeaders, errorMessage, errorResponse, getUserContext, jsonResponse } from "../_shared/http.ts";

const STORAGE_BUCKET = "student-pdfs";
const STORAGE_PAGE_SIZE = 100;
const STORAGE_DELETE_BATCH_SIZE = 100;

async function listFiles(admin: Awaited<ReturnType<typeof getUserContext>>["admin"], folder: string): Promise<string[]> {
  const files: string[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await admin.storage.from(STORAGE_BUCKET).list(folder, {
      limit: STORAGE_PAGE_SIZE,
      offset,
    });
    if (error) throw new Error(`Could not list uploaded files: ${error.message}`);

    for (const entry of data) {
      const path = `${folder}/${entry.name}`;
      if (entry.id === null) {
        files.push(...await listFiles(admin, path));
      } else {
        files.push(path);
      }
    }

    if (data.length < STORAGE_PAGE_SIZE) break;
    offset += STORAGE_PAGE_SIZE;
  }

  return files;
}

async function removeFiles(admin: Awaited<ReturnType<typeof getUserContext>>["admin"], files: string[]) {
  for (let index = 0; index < files.length; index += STORAGE_DELETE_BATCH_SIZE) {
    const batch = files.slice(index, index + STORAGE_DELETE_BATCH_SIZE);
    const { error } = await admin.storage.from(STORAGE_BUCKET).remove(batch);
    if (error) throw new Error(`Could not remove uploaded files: ${error.message}`);
  }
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
    const files = await listFiles(context.admin, context.user.id);
    const { data, error } = await context.admin.auth.admin.deleteUser(context.user.id);
    if (error || !data.user) {
      throw new Error(`Could not delete account: ${error?.message ?? "The account was not found."}`);
    }

    try {
      await removeFiles(context.admin, files);
    } catch (cleanupError) {
      console.error("Account was deleted, but uploaded-file cleanup failed:", cleanupError);
      return jsonResponse({ deleted: true, storageCleanupWarning: true });
    }

    return jsonResponse({ deleted: true, storageCleanupWarning: false });
  } catch (error) {
    console.error("delete-account failed:", error);
    return errorResponse(errorMessage(error, "Could not delete account."), 500);
  }
});
