const MAX_CONTEXT_CHARS = 20_000;
const MAX_SOURCE_CHARS = 6_000;
const MAX_SOURCES = 12;

const errorMessages = {
  AUTH_REQUIRED: 'Sign in to your Herin account to ask a question.',
  INVALID_REQUEST: 'The question or selected PDF text could not be sent. Shorten it and retry.',
  QUOTA: 'Herin AI is rate limited or out of quota. Wait a little and retry.',
  MISSING_API_KEY: 'Herin’s Gemini service is not configured. Ask the Herin project owner to check it.',
  TIMEOUT: 'Herin AI did not finish in time. Retry in a moment.',
  MODEL_UNAVAILABLE: 'Herin’s configured Gemini model is unavailable.',
  PROVIDER_CONFIGURATION: 'Herin’s AI configuration was rejected. Ask the Herin project owner to check it.',
  PROVIDER_UNAVAILABLE: 'Herin AI is temporarily unavailable. Retry later.',
};

function pagesFrom(extracted) {
  if (Array.isArray(extracted?.pages)) return extracted.pages;
  const text = typeof extracted === 'string' ? extracted : extracted?.text;
  return typeof text === 'string' ? [{pageNum: 1, text}] : [];
}

function validDiagram(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || typeof value.title !== 'string' || typeof value.caption !== 'string' || !Array.isArray(value.steps) || value.steps.length < 2 || value.steps.length > 6) return null;
  if (value.steps.some(step => !step || typeof step.label !== 'string' || typeof step.detail !== 'string')) return null;
  return {
    title: value.title.slice(0, 100),
    caption: value.caption.slice(0, 300),
    steps: value.steps.map(step => ({label: step.label.slice(0, 60), detail: step.detail.slice(0, 160)})),
  };
}

export function buildHerinContext(extracted, title, topic = null) {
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

async function responseError(error) {
  const response = error?.context;
  if (!response?.json) return null;
  try {
    return await (response.clone?.() || response).json();
  } catch {
    return null;
  }
}

export async function requestHerinAnswer(client, {question, history = [], context = []}) {
  if (!client?.functions?.invoke) throw new Error('Herin AI is not configured in this local environment.');
  if (typeof question !== 'string' || !question.trim() || question.length > 2000) throw new Error('Enter a question of 2,000 characters or fewer.');
  if (!Array.isArray(history) || history.length > 8 || history.some(message => !['user', 'assistant'].includes(message?.role) || typeof message.text !== 'string' || !message.text.trim() || message.text.length > 10_000)) {
    throw new Error('The recent conversation is too long to send. Clear it and try again.');
  }
  if (!Array.isArray(context) || !context.length || context.length > MAX_SOURCES || context.some(source => source?.kind !== 'pdf' || typeof source.title !== 'string' || !source.title.trim() || typeof source.text !== 'string' || !source.text.trim() || source.text.length > MAX_SOURCE_CHARS || (source.page != null && (!Number.isInteger(source.page) || source.page < 1))) || context.reduce((sum, source) => sum + source.text.length, 0) > MAX_CONTEXT_CHARS) {
    throw new Error('The selected PDF text is invalid or too large. Choose a smaller topic.');
  }

  const {data, error} = await client.functions.invoke('generate-study-content', {
    body: {action: 'ask', question: question.trim(), history, context},
  });
  if (error || data?.success === false) {
    const body = data || await responseError(error);
    const code = body?.error?.code || body?.code;
    if (errorMessages[code]) throw new Error(errorMessages[code]);
    if (error?.context?.status === 404) throw new Error('Herin AI endpoint is unavailable. Ask the Herin project owner to check its deployment.');
    if (error?.context?.status === 401) throw new Error(errorMessages.AUTH_REQUIRED);
    if (error?.context?.status === 429) throw new Error(errorMessages.QUOTA);
    if (error?.name === 'FunctionsFetchError') throw new Error('Herin AI could not be reached. Check your internet connection and retry.');
    if (error) throw new Error('Herin AI could not complete the request. Retry later.');
    throw new Error('Herin AI returned an error. Retry later.');
  }
  if (data?.success !== true || typeof data.answer !== 'string' || !data.answer.trim() || !Array.isArray(data.source_pages) || data.source_pages.some(page => !Number.isInteger(page) || page < 1)) {
    throw new Error('Herin AI returned an invalid answer. Retry with a shorter question.');
  }

  const pages = new Set(context.map(source => source.page).filter(Number.isInteger));
  if (data.source_pages.some(page => !pages.has(page))) throw new Error('Herin AI returned an invalid page reference. Retry the question.');
  return {
    answer: data.answer.trim(),
    sourcePages: [...new Set(data.source_pages)],
    diagram: validDiagram(data.diagram),
  };
}
