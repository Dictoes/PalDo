const MAX_CONTEXT_CHARS = 20_000;
const MAX_SOURCE_CHARS = 6_000;
const MAX_SOURCES = 12;

function pagesFrom(extracted) {
  if (Array.isArray(extracted?.pages)) return extracted.pages;
  const text = typeof extracted === 'string' ? extracted : extracted?.text;
  return typeof text === 'string' ? [{pageNum: 1, text}] : [];
}

export function buildStudyContext(extracted, title, topic = null) {
  const safeTitle = String(title || 'Study PDF').trim().slice(0, 180) || 'Study PDF';
  const pages = pagesFrom(extracted);
  const context = [];
  let total = 0;

  for (const page of pages) {
    if (!Number.isInteger(page?.pageNum) || page.pageNum < 1 || typeof page.text !== 'string') continue;
    if (topic && (page.pageNum < topic.start_page || page.pageNum > topic.end_page)) continue;

    const text = page.text.replace(/\u0000/g, '').trim();
    for (let offset = 0; offset < text.length && context.length < MAX_SOURCES && total < MAX_CONTEXT_CHARS; offset += MAX_SOURCE_CHARS) {
      const length = Math.min(MAX_SOURCE_CHARS, MAX_CONTEXT_CHARS - total);
      const excerpt = text.slice(offset, offset + length).trim();
      if (!excerpt) continue;
      context.push({kind: 'pdf', title: safeTitle, page: page.pageNum, text: excerpt});
      total += excerpt.length;
    }
    if (context.length >= MAX_SOURCES || total >= MAX_CONTEXT_CHARS) break;
  }

  if (!context.length) throw new Error('This PDF topic has no readable text to ask about.');
  return context;
}

function validateQuestion({question, history = [], context}) {
  if (typeof question !== 'string' || !question.trim() || question.length > 2000) {
    throw new Error('Enter a question of 2,000 characters or fewer.');
  }
  if (!Array.isArray(history) || history.length > 8 || history.some(message =>
    !['user', 'assistant'].includes(message?.role) ||
    typeof message.text !== 'string' ||
    !message.text.trim() ||
    message.text.length > 10_000
  )) {
    throw new Error('The recent conversation is too long to send. Clear it and try again.');
  }
  if (!Array.isArray(context) || !context.length || context.length > MAX_SOURCES || context.some(source =>
    source?.kind !== 'pdf' ||
    typeof source.title !== 'string' ||
    !source.title.trim() ||
    typeof source.text !== 'string' ||
    !source.text.trim() ||
    source.text.length > MAX_SOURCE_CHARS ||
    (source.page != null && (!Number.isInteger(source.page) || source.page < 1))
  ) || context.reduce((sum, source) => sum + source.text.length, 0) > MAX_CONTEXT_CHARS) {
    throw new Error('The selected PDF text is invalid or too large. Choose a smaller topic.');
  }
}

const errorMessages = {
  MISSING_API_KEY: 'Add PALDO_GEMINI_API_KEY to .env.local, then restart npm run dev.',
  INVALID_REQUEST: 'The question or selected PDF text could not be sent. Shorten it and retry.',
  QUOTA: 'Gemini’s free-tier rate limit or quota was reached. Wait a little and retry.',
  TIMEOUT: 'Gemini did not finish in time. Retry in a moment.',
  MODEL_UNAVAILABLE: 'The configured Gemini model is unavailable. Check PALDO_GEMINI_MODEL.',
  PROVIDER_CONFIGURATION: 'Gemini rejected the API key or request. Check the key and model access.',
  PROVIDER_UNAVAILABLE: 'Gemini is temporarily unavailable. Check your connection and retry.',
  INVALID_RESPONSE: 'Gemini returned an incomplete or invalid answer. Retry with a shorter question.',
};

export async function requestStudyAnswer({question, history = [], context}, fetcher = fetch) {
  validateQuestion({question, history, context});

  let response;
  try {
    response = await fetcher('/api/study/ask', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({question: question.trim(), history, context}),
    });
  } catch {
    throw new Error('Local Gemini Q&A is available while PalDo is running with npm run dev. Check the dev server and retry.');
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error('The local Gemini service returned an invalid response. Check the dev server and retry.');
  }
  if (!response.ok || data?.success !== true) {
    const code = data?.error?.code;
    if (errorMessages[code]) throw new Error(errorMessages[code]);
    if (response.status === 403) throw new Error('This Gemini endpoint only accepts requests from PalDo running on this computer.');
    throw new Error(data?.error?.message || 'Gemini could not complete the request. Retry later.');
  }
  if (typeof data.answer !== 'string' || !data.answer.trim() || !Array.isArray(data.sourcePages) || data.sourcePages.some(page => !Number.isInteger(page) || page < 1)) {
    throw new Error(errorMessages.INVALID_RESPONSE);
  }
  const pages = new Set(context.map(source => source.page).filter(Number.isInteger));
  if (data.sourcePages.some(page => !pages.has(page))) throw new Error(errorMessages.INVALID_RESPONSE);
  return {answer: data.answer.trim(), sourcePages: [...new Set(data.sourcePages)]};
}
