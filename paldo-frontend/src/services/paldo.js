import * as tus from 'tus-js-client'
import { requireSupabase, supabaseKey, supabaseUrl } from '../lib/supabase'

const PDF_BUCKET = 'student-pdfs'
const MAX_PDF_SIZE = 50 * 1024 * 1024
const STANDARD_UPLOAD_SIZE = 6 * 1024 * 1024

function throwIfError(error) {
  if (error) throw new Error(error.message || 'Supabase request failed.')
}

async function invokeFunction(name, body) {
  const { data, error } = await requireSupabase().functions.invoke(name, { body })
  if (!error) return data

  let message = error.message || 'Edge Function request failed.'
  if (error.context instanceof Response) {
    const responseBody = await error.context.clone().json().catch(() => null)
    if (responseBody?.error) message = responseBody.error
    if (error.context.status === 429 && responseBody?.nextRetryAt) {
      message += ` Retry after ${new Date(responseBody.nextRetryAt).toLocaleTimeString()}.`
    } else if (error.context.status === 503 && Number.isInteger(responseBody?.retryAfter)) {
      message += ` Try again in ${responseBody.retryAfter} seconds.`
    }
  }
  throw new Error(message)
}

function uploadLargePdf(file, storagePath, accessToken) {
  return new Promise((resolve, reject) => {
    const upload = new tus.Upload(file, {
      endpoint: `${supabaseUrl}/storage/v1/upload/resumable`,
      headers: {
        authorization: `Bearer ${accessToken}`,
        apikey: supabaseKey,
      },
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      chunkSize: STANDARD_UPLOAD_SIZE,
      metadata: {
        bucketName: PDF_BUCKET,
        objectName: storagePath,
        contentType: 'application/pdf',
        cacheControl: '3600',
      },
      retryDelays: [0, 3000, 5000, 10000, 20000],
      onError: (error) => reject(new Error(`PDF upload failed: ${error.message}`)),
      onSuccess: resolve,
    })
    upload.start()
  })
}

export async function listMaterials() {
  const { data, error } = await requireSupabase()
    .from('materials')
    .select('id,title,storage_path,original_filename,file_size,status,pages,created_at')
    .order('created_at', { ascending: false })

  throwIfError(error)
  return (data || []).map((material) => ({
    ...material,
    fileName: material.original_filename,
    createdAt: material.created_at,
  }))
}

export async function updateMaterialTitle(materialId, title) {
  const normalizedTitle = typeof title === 'string' ? title.trim() : ''
  if (!normalizedTitle || normalizedTitle.length > 200) {
    throw new Error('Enter a title between 1 and 200 characters.')
  }

  const { data, error } = await requireSupabase()
    .from('materials')
    .update({ title: normalizedTitle })
    .eq('id', materialId)
    .select('id,title')
    .maybeSingle()

  throwIfError(error)
  if (!data) throw new Error('Material not found or you do not have permission to rename it.')
  return data
}

export async function uploadMaterial(file) {
  if (!file || (!file.type && !file.name.toLowerCase().endsWith('.pdf')) || (file.type && file.type !== 'application/pdf')) {
    throw new Error('Choose a PDF file to upload.')
  }
  if (file.size <= 0 || file.size > MAX_PDF_SIZE) {
    throw new Error('PDF files must be larger than 0 bytes and no larger than 50 MB.')
  }

  const client = requireSupabase()
  const { data: userResult, error: userError } = await client.auth.getUser()
  throwIfError(userError)
  if (!userResult.user) throw new Error('Your session expired. Sign in again to upload a PDF.')
  const { data: sessionResult, error: sessionError } = await client.auth.getSession()
  throwIfError(sessionError)
  if (!sessionResult.session?.access_token) throw new Error('Your session expired. Sign in again to upload a PDF.')

  const materialId = crypto.randomUUID()
  const safeFilename = file.name.replace(/[^\w.-]/g, '_').slice(-180) || `${materialId}.pdf`
  const storagePath = `${userResult.user.id}/${materialId}/${safeFilename}`

  if (file.size > STANDARD_UPLOAD_SIZE) {
    await uploadLargePdf(file, storagePath, sessionResult.session.access_token)
  } else {
    const { error: uploadError } = await client.storage
      .from(PDF_BUCKET)
      .upload(storagePath, file, { contentType: 'application/pdf', upsert: false })
    throwIfError(uploadError)
  }

  const { data: material, error: insertError } = await client
    .from('materials')
    .insert({
      id: materialId,
      user_id: userResult.user.id,
      title: file.name.replace(/\.pdf$/i, ''),
      storage_path: storagePath,
      original_filename: file.name,
      mime_type: 'application/pdf',
      file_size: file.size,
      status: 'uploaded',
    })
    .select('id,title,storage_path,original_filename,file_size,status,pages,created_at')
    .single()

  if (insertError) {
    const { error: cleanupError } = await client.storage.from(PDF_BUCKET).remove([storagePath])
    if (cleanupError) {
      throw new Error(`Could not save PDF metadata (${insertError.message}); uploaded-file cleanup also failed (${cleanupError.message}).`)
    }
    throw new Error(insertError.message)
  }

  let processingError = null
  try {
    await invokeFunction('process-material', { materialId })
  } catch (error) {
    processingError = error.message || 'PDF processing could not be reached.'
  }
  return {
    material: { ...material, fileName: material.original_filename, createdAt: material.created_at },
    processingError,
  }
}

export async function deleteMaterial(material) {
  const client = requireSupabase()
  const { data: deletedMaterial, error: deleteError } = await client
    .from('materials')
    .delete()
    .eq('id', material.id)
    .select('id')
    .maybeSingle()
  throwIfError(deleteError)
  if (!deletedMaterial) throw new Error('Material not found or you do not have permission to delete it.')

  const { error: storageError } = await client.storage.from(PDF_BUCKET).remove([material.storage_path])
  if (storageError) {
    throw new Error(`The material and its saved study content were deleted, but the PDF file could not be removed from storage: ${storageError.message}`)
  }
}

export async function getMaterialStudyContent(materialId) {
  const client = requireSupabase()
  const [summaryResult, flashcardResult] = await Promise.all([
    client.from('ai_summaries')
      .select('id,summary_title,summary_text,key_points,citations,created_at')
      .eq('material_id', materialId)
      .eq('status', 'completed')
      .order('created_at', { ascending: false }),
    client.from('flashcards')
      .select('id,front,back,source_pages,difficulty,created_at')
      .eq('material_id', materialId)
      .order('created_at', { ascending: false }),
  ])
  throwIfError(summaryResult.error)
  throwIfError(flashcardResult.error)

  return {
    summaries: summaryResult.data || [],
    flashcards: flashcardResult.data || [],
  }
}

export async function getMaterialPdfUrl(materialId, download = false) {
  const client = requireSupabase()
  const { data: material, error: materialError } = await client
    .from('materials')
    .select('storage_path')
    .eq('id', materialId)
    .single()
  throwIfError(materialError)

  const { data, error } = await client.storage
    .from(PDF_BUCKET)
    .createSignedUrl(material.storage_path, 60 * 60, { download })
  throwIfError(error)
  return data.signedUrl
}

export async function updateProfileName(fullName) {
  const { data, error } = await requireSupabase().auth.updateUser({
    data: { full_name: fullName.trim() },
  })
  throwIfError(error)
  return data.user
}

export async function deleteAccount() {
  const result = await invokeFunction('delete-account', {})
  if (result?.deleted !== true) throw new Error('Could not confirm account deletion. Please try again.')
  return result
}

export async function sendPasswordReset(email) {
  const { error } = await requireSupabase().auth.resetPasswordForEmail(email, {
    redirectTo: window.location.origin,
  })
  throwIfError(error)
}

export async function updateAccountPassword(password) {
  const { error } = await requireSupabase().auth.updateUser({ password })
  throwIfError(error)
}

export async function generateStudyPack(input) {
  return invokeFunction('generate-study-pack', input)
}

export async function askPalDo(messages, materialId) {
  const result = await invokeFunction('paldo-assistant', {
    messages,
    ...(materialId ? { materialId } : {}),
  })
  if (typeof result?.reply !== 'string' || !result.reply.trim()) {
    throw new Error('PalDo could not provide a response. Please try again.')
  }
  return result.reply.trim()
}

export async function listQuizzes() {
  const { data, error } = await requireSupabase()
    .from('quizzes')
    .select('id,title,skill_domain,difficulty,question_count,created_at')
    .eq('status', 'ready')
    .order('created_at', { ascending: false })

  throwIfError(error)
  return data || []
}

export async function startQuiz(quizId) {
  return invokeFunction('start-quiz', { quizId })
}

export async function deleteQuiz(quizId) {
  return invokeFunction('delete-quiz', { quizId })
}

export async function submitQuiz(attemptId, answers) {
  return invokeFunction('submit-quiz', { attemptId, answers })
}

export async function getProgressOverview() {
  const client = requireSupabase()
  const [attemptResult, masteryResult] = await Promise.all([
    client.from('quiz_attempts')
      .select('score,max_score,percent,submitted_at,status')
      .in('status', ['submitted', 'graded'])
      .order('submitted_at', { ascending: false }),
    client.from('topic_mastery')
      .select('topic,mastery_score,attempts,last_practiced_at')
      .order('mastery_score', { ascending: true }),
  ])
  throwIfError(attemptResult.error)
  throwIfError(masteryResult.error)

  const attempts = attemptResult.data || []
  const mastery = masteryResult.data || []
  const averageScore = attempts.length
    ? Math.round(attempts.reduce((sum, attempt) => sum + Number(attempt.percent || 0), 0) / attempts.length)
    : 0
  const activityDays = [...new Set(attempts
    .filter((attempt) => attempt.submitted_at)
    .map((attempt) => new Date(attempt.submitted_at).toISOString().slice(0, 10)))]
    .sort((left, right) => right.localeCompare(left))
  let studyStreak = 0
  if (activityDays.length) {
    const today = new Date()
    const currentDay = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()))
    const latestActivity = new Date(`${activityDays[0]}T00:00:00.000Z`)
    const daysSinceLastActivity = Math.round((currentDay.getTime() - latestActivity.getTime()) / 86400000)
    if (daysSinceLastActivity <= 1) {
      let expectedDate = latestActivity
      for (const activityDay of activityDays) {
        const activityDate = new Date(`${activityDay}T00:00:00.000Z`)
        if (activityDate.getTime() !== expectedDate.getTime()) break
        studyStreak += 1
        expectedDate = new Date(expectedDate.getTime() - 86400000)
      }
    }
  }

  return {
    totalAttempts: attempts.length,
    completedAttempts: attempts.length,
    averageScore,
    overallProgress: mastery.length
      ? Math.round(mastery.reduce((sum, item) => sum + Number(item.mastery_score || 0), 0) / mastery.length)
      : averageScore,
    weakTopics: mastery.filter((item) => Number(item.mastery_score) < 60).map((item) => item.topic),
    studyStreak,
    scoreHistory: attempts.slice(0, 12).reverse().map((attempt) => ({
      name: attempt.submitted_at ? new Date(attempt.submitted_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '',
      score: Number(attempt.percent || 0),
    })),
    topicMastery: mastery.map((item) => ({ name: item.topic, value: Number(item.mastery_score || 0) })),
  }
}

export async function listRecommendations() {
  const { data, error } = await requireSupabase()
    .from('recommendations')
    .select('id,topic,recommendation_type,recommendation_payload,reason_code,status,created_at')
    .eq('status', 'pending')
    .order('created_at', { ascending: false })
  throwIfError(error)

  return (data || []).map((item) => ({
    ...item,
    title: item.recommendation_payload?.title || `${item.recommendation_type.replaceAll('_', ' ')}: ${item.topic}`,
    description: item.recommendation_payload?.description || item.reason_code,
  }))
}

export async function actOnRecommendation(recommendationId, action) {
  return invokeFunction('recommendation-action', { recommendationId, action })
}

export async function listIncorrectAnswers() {
  return (await invokeFunction('review-incorrect-answers', {})) || []
}
