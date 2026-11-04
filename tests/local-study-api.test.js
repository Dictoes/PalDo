import test from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { createLocalStudyApiHandler } from '../scripts/localStudyApi.js'

const validRequest = {
  pdfId: '00000000-0000-4000-8000-000000000000',
  requestId: '11111111-1111-4111-8111-111111111111',
  contentType: 'flashcards',
  quantity: 2,
  difficulty: 'mixed',
  quizType: 'all',
}

function invoke(handler, { body, address = '127.0.0.1', origin = 'http://localhost:5173', method = 'POST', contentType = 'application/json' } = {}) {
  const req = Readable.from([JSON.stringify(body)])
  req.method = method
  req.socket = { remoteAddress: address }
  req.headers = { host: 'localhost:5173', origin, 'content-type': contentType }
  const response = { headers: {}, setHeader(name, value) { this.headers[name] = value }, end(value) { this.body = JSON.parse(value) } }
  return handler(req, response).then(() => response)
}

test('local study API validates source, invokes Gemini pipeline, and returns generated materials', async () => {
  let generated
  const handler = createLocalStudyApiHandler({
    env: { PALDO_GEMINI_API_KEY: 'test-key' },
    generate: async (sections, request, options) => {
      generated = { sections, request, options }
      return { flashcards: [{ question: 'Q', answer: 'A' }], quiz_questions: [], summaries: [] }
    },
  })
  const response = await invoke(handler, {
    body: { request: validRequest, extractedText: 'A readable source passage.' },
  })

  assert.equal(response.statusCode, 200)
  assert.equal(response.body.success, true)
  assert.equal(response.body.flashcardCount, 1)
  assert.equal(response.body.contentType, 'flashcards')
  assert.equal(generated.options.key, 'test-key')
  assert.equal(generated.sections[0].text.includes('A readable source passage.'), true)
})

test('local study API reports missing Gemini configuration without exposing source text', async () => {
  const handler = createLocalStudyApiHandler()
  const response = await invoke(handler, {
    body: { request: validRequest, extractedText: 'private PDF passage' },
  })

  assert.equal(response.statusCode, 503)
  assert.equal(response.body.error.code, 'MISSING_API_KEY')
  assert.doesNotMatch(JSON.stringify(response.body), /private PDF passage/)
})

test('local study API rejects remote and cross-origin requests', async () => {
  const handler = createLocalStudyApiHandler()
  const remote = await invoke(handler, {
    address: '203.0.113.8',
    body: { request: validRequest, extractedText: 'text' },
  })
  const crossOrigin = await invoke(handler, {
    origin: 'https://attacker.example',
    body: { request: validRequest, extractedText: 'text' },
  })

  assert.equal(remote.statusCode, 403)
  assert.equal(crossOrigin.statusCode, 403)
})
