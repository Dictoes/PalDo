import test from 'node:test';
import assert from 'node:assert/strict';
import {buildStudyContext, requestStudyAnswer} from '../src/utils/studyChat.js';

test('study context is page-scoped, bounded, and includes only readable PDF text', () => {
  const pages = Array.from({length: 15}, (_, index) => ({pageNum: index + 1, text: `${index + 1}`.repeat(8000)}));
  const context = buildStudyContext({pages}, 'Lesson', {start_page: 4, end_page: 8});

  assert.ok(context.length <= 12);
  assert.ok(context.reduce((sum, source) => sum + source.text.length, 0) <= 20_000);
  assert.ok(context.every(source => source.kind === 'pdf' && source.title === 'Lesson' && source.page >= 4 && source.page <= 8 && source.text.length <= 6000));
  assert.deepEqual([...new Set(context.map(source => source.page))], [4, 5, 6]);
  assert.throws(() => buildStudyContext({pages: [{pageNum: 1, text: ' \u0000 '}]}, 'Empty'), /no readable text/);
});

test('local Gemini Q&A sends a bounded payload and validates page citations', async () => {
  let invocation;
  const context = buildStudyContext({pages: [{pageNum: 2, text: 'Lesson text.'}]}, 'Lesson');
  const fetcher = async (...args) => {
    invocation = args;
    return {ok: true, status: 200, json: async () => ({success: true, answer: 'A clear explanation. [Page 2]', sourcePages: [2]})};
  };
  const result = await requestStudyAnswer({question: 'Explain this.', history: [{role: 'user', text: 'Earlier question'}], context}, fetcher);

  assert.equal(invocation[0], '/api/study/ask');
  assert.equal(invocation[1].method, 'POST');
  assert.deepEqual(JSON.parse(invocation[1].body), {question: 'Explain this.', history: [{role: 'user', text: 'Earlier question'}], context});
  assert.deepEqual(result, {answer: 'A clear explanation. [Page 2]', sourcePages: [2]});
});

test('local Gemini Q&A reports a missing key and rejects citations outside the selected PDF context', async () => {
  const fetcher = async () => ({
    ok: false,
    status: 503,
    json: async () => ({success: false, error: {code: 'MISSING_API_KEY'}}),
  });
  const request = {question: 'Question', context: [{kind: 'pdf', title: 'Lesson', page: 1, text: 'Text'}]};
  await assert.rejects(requestStudyAnswer(request, fetcher), /Add PALDO_GEMINI_API_KEY/);

  await assert.rejects(requestStudyAnswer(request, async () => ({
    ok: true,
    status: 200,
    json: async () => ({success: true, answer: 'Answer [Page 9]', sourcePages: [9]}),
  })), /incomplete or invalid answer/);
});
