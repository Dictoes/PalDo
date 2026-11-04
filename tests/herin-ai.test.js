import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHerinContext, requestHerinAnswer} from '../src/utils/herinAiChat.js';

test('Herin context is page-scoped, bounded, and includes only readable PDF text', () => {
  const pages = Array.from({length: 15}, (_, index) => ({pageNum: index + 1, text: `${index + 1}`.repeat(8000)}));
  const context = buildHerinContext({pages}, 'Lesson', {start_page: 4, end_page: 8});

  assert.ok(context.length <= 12);
  assert.ok(context.reduce((sum, source) => sum + source.text.length, 0) <= 20_000);
  assert.ok(context.every(source => source.kind === 'pdf' && source.title === 'Lesson' && source.page >= 4 && source.page <= 8 && source.text.length <= 6000));
  assert.deepEqual([...new Set(context.map(source => source.page))], [4, 5, 6]);
  assert.throws(() => buildHerinContext({pages: [{pageNum: 1, text: ' \u0000 '}]}, 'Empty'), /no readable text/);
});

test('Herin Q&A sends only the ask payload and validates the answer and source pages', async () => {
  let invocation;
  const client = {functions: {invoke: async (...args) => {
    invocation = args;
    return {data: {success: true, answer: 'A clear explanation.', source_pages: [2], diagram: null}, error: null};
  }}};
  const context = buildHerinContext({pages: [{pageNum: 2, text: 'Lesson text.'}]}, 'Lesson');
  const result = await requestHerinAnswer(client, {question: 'Explain this.', history: [], context});

  assert.equal(invocation[0], 'generate-study-content');
  assert.deepEqual(invocation[1].body, {action: 'ask', question: 'Explain this.', history: [], context});
  assert.deepEqual(result, {answer: 'A clear explanation.', sourcePages: [2], diagram: null});
});

test('Herin Q&A maps authentication failures and rejects invalid response citations', async () => {
  const authClient = {functions: {invoke: async () => ({data: {success: false, error: {code: 'AUTH_REQUIRED'}}, error: null})}};
  await assert.rejects(requestHerinAnswer(authClient, {question: 'Question', context: [{kind: 'pdf', title: 'Lesson', page: 1, text: 'Text'}]}), /Sign in to your Herin account/);

  const invalidClient = {functions: {invoke: async () => ({data: {success: true, answer: 'Answer', source_pages: [9]}, error: null})}};
  await assert.rejects(requestHerinAnswer(invalidClient, {question: 'Question', context: [{kind: 'pdf', title: 'Lesson', page: 1, text: 'Text'}]}), /invalid page reference/);
});
