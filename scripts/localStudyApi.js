import { StudyError, generateSections, sectionsFrom, validateRequest } from '../supabase/functions/generate-study-content/core.js'

const MAX_BODY_BYTES = 1_100_000
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

function isLocalRequest(req) {
  const address = req.socket?.remoteAddress
  const host = req.headers.host
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address) || !host) return false
  if (!LOCAL_HOSTS.has(host.split(':')[0]) && !host.startsWith('[::1]:')) return false
  if (!req.headers.origin) return true
  try {
    const origin = new URL(req.headers.origin)
    return LOCAL_HOSTS.has(origin.hostname) && origin.host === host
  } catch {
    return false
  }
}

function send(res, status, body) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}

async function readBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += bytes.length
    if (size > MAX_BODY_BYTES) throw new StudyError('INVALID_REQUEST', 'The selected PDF text is too large. Choose a smaller topic.')
    chunks.push(bytes)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new StudyError('INVALID_REQUEST', 'The AI request was not valid JSON.')
  }
}

export function createLocalStudyApiHandler({ env = {}, generate = generateSections } = {}) {
  return async function localStudyApiHandler(req, res) {
    if (!isLocalRequest(req)) {
      send(res, 403, { success: false, error: { code: 'LOCAL_ONLY', message: 'This AI endpoint is available only from PalDo on this computer.' } })
      return
    }
    if (req.method !== 'POST') {
      send(res, 405, { success: false, error: { code: 'INVALID_REQUEST', message: 'Use POST.' } })
      return
    }
    if (!req.headers['content-type']?.toLowerCase().startsWith('application/json')) {
      send(res, 415, { success: false, error: { code: 'INVALID_REQUEST', message: 'Use a JSON request.' } })
      return
    }

    let stage = 'request_validation'
    try {
      const body = await readBody(req)
      const request = validateRequest(body?.request)
      const topic = body.topic ?? null
      if (topic && (!Number.isInteger(topic.start_page) || !Number.isInteger(topic.end_page) || topic.start_page < 1 || topic.end_page < topic.start_page)) {
        throw new StudyError('INVALID_REQUEST', 'Choose a valid page range.')
      }
      stage = 'text_validation'
      const sections = sectionsFrom(body.extractedText, topic)
      stage = 'gemini'
      const result = await generate(sections, request, {
        key: env.PALDO_GEMINI_API_KEY,
        model: env.PALDO_GEMINI_MODEL || undefined,
      })
      send(res, 200, {
        ...result,
        success: true,
        saved: true,
        contentType: request.contentType,
        flashcardCount: result.flashcards.length,
        quizCount: result.quiz_questions.length,
      })
    } catch (error) {
      const safe = error instanceof StudyError
        ? error
        : new StudyError('UNAVAILABLE', 'The local AI service could not complete the request. Check the dev server and retry.', 503)
      if (!(error instanceof StudyError)) {
        console.error(JSON.stringify({ event: 'local_study_generation_failed', stage, code: safe.code }))
      }
      send(res, safe.status, { success: false, error: { code: safe.code, message: safe.message } })
    }
  }
}

export function localStudyApi(env) {
  return {
    name: 'paldo-local-study-api',
    configureServer(server) {
      server.middlewares.use('/api/study/generate', createLocalStudyApiHandler({ env }))
    },
  }
}
