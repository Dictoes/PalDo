import * as pdfjs from "npm:pdfjs-dist@4.10.38/legacy/build/pdf.mjs";
import { corsHeaders, errorMessage, errorResponse, getUserContext, jsonResponse, parseJson } from "../_shared/http.ts";

const BUCKET = "student-pdfs";
const PAGE_CHUNK_CHARACTERS = 4800;
const CHUNK_OVERLAP_CHARACTERS = 400;

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: { ...corsHeaders } });
  if (request.method !== "POST") return errorResponse("Method not allowed.", 405);

  let context;
  let materialId: string | null = null;
  try {
    context = await getUserContext(request);
  } catch (error) {
    return errorResponse(errorMessage(error, "Authentication failed."), 401);
  }

  try {
    const body = await parseJson(request);
    if (typeof body.materialId !== "string") return errorResponse("materialId is required.");
    materialId = body.materialId;

    const { user, admin } = context;
    const { data: material, error: materialError } = await admin.from("materials")
      .select("id,user_id,storage_path,status")
      .eq("id", body.materialId)
      .eq("user_id", user.id)
      .single();
    if (materialError || !material) return errorResponse("Material not found.", 404);

    const { error: extractingError } = await admin.from("materials")
      .update({ status: "extracting" })
      .eq("id", material.id)
      .eq("user_id", user.id);
    if (extractingError) throw new Error(`Could not update material status: ${extractingError.message}`);
    const { data: file, error: downloadError } = await admin.storage.from(BUCKET).download(material.storage_path);
    if (downloadError || !file) throw new Error("Could not retrieve the stored PDF.");

    const bytes = new Uint8Array(await file.arrayBuffer());
    const document = await pdfjs.getDocument({
      data: bytes,
      disableWorker: true,
      isEvalSupported: false,
      useSystemFonts: true,
    }).promise;

    const pages = [];
    const chunks = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const text = content.items
        .map((item) => "str" in item ? item.str : "")
        .filter(Boolean)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();

      pages.push({
        material_id: material.id,
        user_id: user.id,
        page_number: pageNumber,
        extracted_text: text,
      });

      let chunkIndex = 0;
      for (let start = 0; start < text.length; start += PAGE_CHUNK_CHARACTERS - CHUNK_OVERLAP_CHARACTERS) {
        const chunkText = text.slice(start, start + PAGE_CHUNK_CHARACTERS).trim();
        if (chunkText) {
          chunks.push({
            material_id: material.id,
            user_id: user.id,
            page_number: pageNumber,
            chunk_index: chunkIndex,
            chunk_text: chunkText,
            token_count: Math.ceil(chunkText.length / 4),
          });
          chunkIndex += 1;
        }
      }
    }

    if (!pages.length || chunks.length === 0) {
      throw new Error("No selectable text was found. Scanned PDFs require OCR before they can be used for study generation.");
    }

    const { error: deletePagesError } = await admin.from("material_pages").delete().eq("material_id", material.id);
    if (deletePagesError) throw new Error(`Could not replace prior extracted pages: ${deletePagesError.message}`);
    const { error: deleteChunksError } = await admin.from("material_chunks").delete().eq("material_id", material.id);
    if (deleteChunksError) throw new Error(`Could not replace prior PDF chunks: ${deleteChunksError.message}`);
    for (let index = 0; index < pages.length; index += 200) {
      const { error: pagesError } = await admin.from("material_pages").insert(pages.slice(index, index + 200));
      if (pagesError) throw new Error(`Could not save extracted pages: ${pagesError.message}`);
    }
    for (let index = 0; index < chunks.length; index += 200) {
      const { error: chunksError } = await admin.from("material_chunks").insert(chunks.slice(index, index + 200));
      if (chunksError) throw new Error(`Could not save PDF chunks: ${chunksError.message}`);
    }

    const { error: updateError } = await admin.from("materials")
      .update({ status: "processed", pages: document.numPages })
      .eq("id", material.id)
      .eq("user_id", user.id);
    if (updateError) throw new Error(`Could not mark PDF as processed: ${updateError.message}`);

    return jsonResponse({ materialId: material.id, pages: document.numPages, chunkCount: chunks.length });
  } catch (error) {
    const { admin, user } = context;
    if (materialId) {
      const { error: statusError } = await admin.from("materials")
        .update({ status: "failed" })
        .eq("id", materialId)
        .eq("user_id", user.id);
      if (statusError) console.error("Could not mark failed material:", statusError.message);
    }
    console.error("process-material failed:", error);
    return errorResponse(errorMessage(error, "PDF processing failed."), 422);
  }
});
