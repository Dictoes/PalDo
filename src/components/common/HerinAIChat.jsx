import React, {useEffect, useRef, useState} from 'react';
import {Loader2, LogOut, Send, Sparkles, Trash2} from 'lucide-react';
import {useApp} from '../../context/AppContext';
import {herinAI, herinAIConfigError} from '../../lib/herinAi';
import {buildHerinContext, requestHerinAnswer} from '../../utils/herinAiChat';
import {storage} from '../../utils/storage';
import {processPdf} from '../../utils/processPdf';

export default function HerinAIChat({meta, topics, topicId, setTopicId}) {
  const app = useApp();
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(!herinAI);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState([]);
  const [busy, setBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [error, setError] = useState('');
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    if (!herinAI) return () => { mounted.current = false; };
    let active = true;
    const {data: {subscription}} = herinAI.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setAuthError('');
      if (!next) setMessages([]);
    });
    herinAI.auth.getSession().then(({data, error: sessionError}) => {
      if (!active) return;
      if (sessionError) setAuthError('Could not restore the Herin sign-in. Please sign in again.');
      setSession(data.session);
      setAuthReady(true);
    }).catch(() => {
      if (active) {
        setAuthError('Could not restore the Herin sign-in. Please sign in again.');
        setAuthReady(true);
      }
    });
    return () => {
      active = false;
      mounted.current = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    setMessages([]);
    setError('');
  }, [meta.id, topicId]);

  async function signIn(event) {
    event.preventDefault();
    setAuthError('');
    setBusy(true);
    try {
      const {data, error: signInError} = await herinAI.auth.signInWithPassword({email: email.trim(), password});
      if (signInError) throw signInError;
      setSession(data.session);
      setPassword('');
    } catch (signInError) {
      setAuthError(signInError.message || 'Herin sign-in failed. Check your credentials and retry.');
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setAuthError('');
    setBusy(true);
    try {
      const {error: signOutError} = await herinAI.auth.signOut();
      if (signOutError) throw signOutError;
    } catch {
      setAuthError('Could not sign out from Herin. Retry.');
    } finally {
      setBusy(false);
    }
  }

  async function submitQuestion(event) {
    event.preventDefault();
    if (busy || !session) return;
    setError('');
    setBusy(true);
    try {
      let extracted = storage.getExtractedTexts()[meta.id];
      const text = typeof extracted === 'string' ? extracted : extracted?.text;
      if (!text?.trim()) {
        const file = await app.getPdfFile(meta.id);
        if (!file) throw Error('The original PDF is unavailable. Reopen it and retry.');
        await processPdf(file, meta, app);
        extracted = storage.getExtractedTexts()[meta.id];
      }

      const selectedTopic = topics.find(topic => topic.id === topicId) || null;
      const context = buildHerinContext(extracted, meta.name, selectedTopic);
      const history = messages.slice(-8).map(({role, text: messageText}) => ({role, text: messageText.slice(0, 10_000)}));
      while (history[0]?.role === 'assistant') history.shift();
      const answer = await requestHerinAnswer(herinAI, {question, history, context});
      if (!mounted.current) return;
      setMessages(previous => [...previous, {role: 'user', text: question.trim()}, {role: 'assistant', ...answer}].slice(-20));
      setQuestion('');
    } catch (askError) {
      if (mounted.current) setError(askError.message || 'Herin AI could not answer. Retry.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  return <section className="herin-ai-chat" aria-labelledby="herin-ai-title">
    <header className="herin-ai-chat-heading">
      <div>
        <h3 id="herin-ai-title"><Sparkles size={18} aria-hidden="true"/> Ask about this PDF with Herin AI</h3>
        <p>Sign in with your existing Herin account. This is separate from your PalDo workspace account.</p>
      </div>
      {session&&<button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={signOut}><LogOut size={15} aria-hidden="true"/> Sign out</button>}
    </header>

    <p className="herin-ai-privacy">Your question, recent chat, and up to 20,000 characters from the beginning of the PDF or selected topic are sent to Herin and Google Gemini. Q&amp;A is not saved to either study library.</p>

    {herinAIConfigError
      ? <p className="herin-ai-notice" role="alert">{herinAIConfigError}</p>
      : !herinAI
        ? <p className="herin-ai-notice" role="status">Set VITE_HERIN_SUPABASE_URL and VITE_HERIN_SUPABASE_ANON_KEY in .env.local, then restart npm run dev.</p>
        : !authReady
          ? <p className="herin-ai-notice" role="status">Checking Herin sign-in…</p>
          : !session
            ? <form className="herin-ai-signin" onSubmit={signIn}>
              <label className="field">Herin account email<input className="input" type="email" autoComplete="username" required value={email} onChange={event=>setEmail(event.target.value)}/></label>
              <label className="field">Herin password<input className="input" type="password" autoComplete="current-password" required value={password} onChange={event=>setPassword(event.target.value)}/></label>
              <button className="btn btn-secondary" disabled={busy}>{busy&&<Loader2 className="ai-spinner" size={16}/>} Sign in to Herin</button>
              {authError&&<p role="alert">{authError}</p>}
            </form>
            : <>
              <label className="field herin-ai-topic">PDF context
                <select className="select" value={topicId} disabled={busy} onChange={event=>setTopicId(event.target.value)}>
                  <option value="">Beginning of the PDF</option>
                  {topics.map(topic=><option key={topic.id} value={topic.id}>{topic.name} (pages {topic.start_page}–{topic.end_page})</option>)}
                </select>
              </label>
              <div className="herin-ai-messages" aria-live="polite">
                {messages.map((message, index)=><article className={`herin-ai-message herin-ai-${message.role}`} key={`${index}-${message.role}`}>
                  <strong>{message.role==='user'?'You':'Herin AI'}</strong>
                  <p>{message.text}</p>
                  {message.sourcePages?.length>0&&<small>Source pages: {message.sourcePages.join(', ')}</small>}
                  {message.diagram&&<div className="herin-ai-diagram"><strong>{message.diagram.title}</strong><p>{message.diagram.caption}</p><ol>{message.diagram.steps?.map((step, stepIndex)=><li key={stepIndex}><b>{step.label}</b><span>{step.detail}</span></li>)}</ol></div>}
                </article>)}
                {busy&&<p className="herin-ai-wait" role="status"><Loader2 className="ai-spinner" size={16}/> Asking Herin AI…</p>}
              </div>
              {error&&<p className="herin-ai-error" role="alert">{error}</p>}
              <form className="herin-ai-ask" onSubmit={submitQuestion}>
                <label className="field" htmlFor="herin-ai-question">Your question</label>
                <textarea id="herin-ai-question" className="textarea" maxLength={2000} required value={question} onChange={event=>setQuestion(event.target.value)} placeholder="Ask a question about this PDF…" disabled={busy}/>
                <div><small>{question.length}/2,000 characters</small><button className="btn btn-primary" disabled={busy||!question.trim()}>{busy?<Loader2 className="ai-spinner" size={16}/>:<Send size={16} aria-hidden="true"/>} Ask Herin AI</button></div>
              </form>
              {messages.length>0&&<button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={()=>{setMessages([]);setError('');}}><Trash2 size={15} aria-hidden="true"/> Clear chat</button>}
            </>}
  </section>;
}
