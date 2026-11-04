import React, {useEffect, useRef, useState} from 'react';
import {Loader2, Send, Sparkles, Trash2} from 'lucide-react';
import {useApp} from '../../context/AppContext';
import {buildStudyContext, requestStudyAnswer} from '../../utils/studyChat';
import {storage} from '../../utils/storage';
import {processPdf} from '../../utils/processPdf';

export default function GeminiPDFChat({meta, topics, topicId, setTopicId}) {
  const app = useApp();
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mounted = useRef(true);
  const localDev = import.meta.env.DEV;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    setMessages([]);
    setError('');
  }, [meta.id, topicId]);

  async function submitQuestion(event) {
    event.preventDefault();
    if (busy || !localDev) return;
    setError('');
    setBusy(true);
    try {
      let extracted = storage.getExtractedTexts()[meta.id];
      const hasText = typeof extracted === 'string'
        ? Boolean(extracted.trim())
        : Boolean(extracted?.text?.trim() || extracted?.pages?.some(page => page.text?.trim()));
      if (!hasText) {
        const file = await app.getPdfFile(meta.id);
        if (!file) throw Error('The original PDF is unavailable. Reopen it and retry.');
        await processPdf(file, meta, app);
        extracted = storage.getExtractedTexts()[meta.id];
      }

      const selectedTopic = topics.find(topic => topic.id === topicId) || null;
      const context = buildStudyContext(extracted, meta.name, selectedTopic);
      const history = messages.slice(-8).map(({role, text}) => ({role, text: text.slice(0, 10_000)}));
      while (history[0]?.role === 'assistant') history.shift();
      const answer = await requestStudyAnswer({question, history, context});
      if (!mounted.current) return;
      setMessages(previous => [...previous, {role: 'user', text: question.trim()}, {role: 'assistant', ...answer}].slice(-20));
      setQuestion('');
    } catch (askError) {
      if (mounted.current) setError(askError.message || 'Gemini could not answer. Retry.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  return <section className="study-chat" aria-labelledby="study-chat-title">
    <header className="study-chat-heading">
      <div>
        <h3 id="study-chat-title"><Sparkles size={18} aria-hidden="true"/> Ask Gemini about this PDF</h3>
        <p>Uses your local PalDo Gemini API key. No Herin sign-in is required.</p>
      </div>
    </header>

    <p className="study-chat-privacy">Your question, recent in-tab chat, and up to 20,000 characters from the selected PDF pages are sent directly to Google Gemini through PalDo’s local development server. Chat history is not saved.</p>

    {!localDev
      ? <p className="study-chat-notice" role="status">PDF Q&amp;A is available in local development. Run npm run dev to use your private Gemini key.</p>
      : <>
        <label className="field study-chat-topic">PDF context
          <select className="select" value={topicId} disabled={busy} onChange={event=>setTopicId(event.target.value)}>
            <option value="">Beginning of the PDF</option>
            {topics.map(topic=><option key={topic.id} value={topic.id}>{topic.name} (pages {topic.start_page}–{topic.end_page})</option>)}
          </select>
        </label>
        <div className="study-chat-messages" aria-live="polite">
          {messages.map((message, index)=><article className={`study-chat-message study-chat-${message.role}`} key={`${index}-${message.role}`}>
            <strong>{message.role==='user'?'You':'Gemini'}</strong>
            <p>{message.text}</p>
            {message.sourcePages?.length>0&&<small>Source pages: {message.sourcePages.join(', ')}</small>}
          </article>)}
          {busy&&<p className="study-chat-wait" role="status"><Loader2 className="ai-spinner" size={16}/> Asking Gemini…</p>}
        </div>
        {error&&<p className="study-chat-error" role="alert">{error}</p>}
        <form className="study-chat-ask" onSubmit={submitQuestion}>
          <label className="field" htmlFor="study-chat-question">Your question</label>
          <textarea id="study-chat-question" className="textarea" maxLength={2000} required value={question} onChange={event=>setQuestion(event.target.value)} placeholder="Ask a question about this PDF…" disabled={busy}/>
          <div><small>{question.length}/2,000 characters</small><button className="btn btn-primary" disabled={busy||!question.trim()}>{busy?<Loader2 className="ai-spinner" size={16}/>:<Send size={16} aria-hidden="true"/>} Ask Gemini</button></div>
        </form>
        {messages.length>0&&<button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={()=>{setMessages([]);setError('');}}><Trash2 size={15} aria-hidden="true"/> Clear chat</button>}
      </>}
  </section>;
}
