import React, {useEffect, useRef, useState} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {Loader2, Sparkles} from 'lucide-react';
import {useApp} from '../../context/AppContext';
import {supabase} from '../../lib/supabase';
import {cloudUser, flushCloud, refreshCloud} from '../../utils/cloudStore';
import {databaseId} from '../../utils/cloudRepository';
import {storage} from '../../utils/storage';
import {processPdf} from '../../utils/processPdf';
import {readStudyResponse} from '../../utils/aiResponse';
import {quizTypeOptions,quizTypeLabels} from '../../utils/quizTypes';
import HerinAIChat from './HerinAIChat';

export default function AIStudyAssistant({meta}) {
  const app=useApp(),navigate=useNavigate();
  const localMode=!supabase;
  const [quantity,setQuantity]=useState(10),[difficulty,setDifficulty]=useState('mixed'),[topicId,setTopicId]=useState(''),[quizType,setQuizType]=useState('all');
  const [topics,setTopics]=useState([]),[summaries,setSummaries]=useState([]),[status,setStatus]=useState('Ready'),[error,setError]=useState('');
  const [busy,setBusy]=useState(false),[result,setResult]=useState(null),[topicForm,setTopicForm]=useState(false);
  const [topicName,setTopicName]=useState(''),[start,setStart]=useState(1),[end,setEnd]=useState(meta.pageCount||1);
  const flight=useRef(false),retry=useRef(null),mounted=useRef(true);
  const owner=useRef(cloudUser());
  const current=()=>mounted.current&&cloudUser()===owner.current;
  async function loadExtras() {
    if(localMode){
      try{
        setTopics(JSON.parse(localStorage.getItem(`paldo:ai-topics:${meta.id}`)||'[]'));
        setSummaries(JSON.parse(localStorage.getItem(`paldo:ai-summaries:${meta.id}`)||'[]'));
      }catch{throw Error('Saved local AI data could not be loaded. Check browser storage and retry.');}
      return;
    }
    const pdfId=await databaseId(meta.id,owner.current);
    const [t,g]=await Promise.all([
      supabase.from('study_topics').select('*').eq('pdf_id',pdfId).eq('user_id',owner.current).order('start_page'),
      supabase.from('study_generations').select('id,result,created_at').eq('pdf_id',pdfId).eq('user_id',owner.current).eq('status','completed').order('created_at',{ascending:false}).limit(20)
    ]);
    if(t.error||g.error)throw Error('AI setup is not complete. Apply the AI study migration and deploy the Edge Function.');
    if(current()){setTopics(t.data);setSummaries(g.data.filter(r=>r.result?.summaries?.length));}
  }
  useEffect(()=>{mounted.current=true;loadExtras().catch(e=>{if(current())setError(e.message);});return()=>{mounted.current=false;};},[meta.id]);
  async function generate(contentType, isRetry=false) {
    if(flight.current)return;
    flight.current=true;setBusy(true);setError('');setResult(null);
    try {
      if(!import.meta.env.DEV&&!owner.current)throw Error('Sign in to generate study materials.');
      if(!isRetry||!retry.current){
        retry.current=import.meta.env.DEV
          ? {pdfId:'00000000-0000-4000-8000-000000000000',classId:null,topicId:null,contentType,quantity:Number(quantity),difficulty,quizType,requestId:crypto.randomUUID()}
          : {pdfId:await databaseId(meta.id,owner.current),classId:await databaseId(meta.classId,owner.current),topicId:topicId||null,contentType,quantity:Number(quantity),difficulty,quizType,requestId:crypto.randomUUID()};
        sessionStorage.setItem(`paldo:ai:${owner.current||'local'}:${meta.id}`,JSON.stringify(retry.current));
      }
      let extracted=storage.getExtractedTexts()[meta.id];
      if(!(typeof extracted==='string'?extracted:extracted?.text)?.trim()) {
        setStatus('Extracting PDF text');
        const file=await app.getPdfFile(meta.id);
        if(!file)throw Error('The original PDF is unavailable. Reopen it and retry.');
        await processPdf(file,meta,app);
        extracted=storage.getExtractedTexts()[meta.id];
      }
      if(!(typeof extracted==='string'?extracted:extracted?.text)?.trim())throw Error('This PDF has no readable text. Run OCR before importing a scanned PDF.');
      if(!current())return;
      setStatus(retry.current.contentType==='summary'?'Generating summary':retry.current.contentType==='quiz'?'Generating quiz':retry.current.contentType==='both'?'Generating flashcards and quiz':'Generating flashcards');
      const request=retry.current.quizType?retry.current:{...retry.current,quizType:'multiple'};
      let data;
      if(import.meta.env.DEV){
        const response=await fetch('/api/study/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({request:retry.current,extractedText:extracted,topic:topics.find(topic=>topic.id===topicId)||null})});
        let body=null;try{body=await response.json();}catch{}
        data=await readStudyResponse({data:body,error:response.ok?null:new Error('Local AI request failed.'),response},request);
        const flashcards=data.flashcards.map(card=>({id:crypto.randomUUID(),pdfId:meta.id,question:card.question,answer:card.answer,difficulty:card.difficulty,sourcePage:card.source_page,generated:true}));
        const quizQuestions=data.quiz_questions.map(question=>({id:crypto.randomUUID(),pdfId:meta.id,type:question.type,question:question.question,options:question.choices||[],expectedItems:question.expected_items,correctAnswer:question.correct_answer,explanation:question.explanation,difficulty:question.difficulty,sourcePage:question.source_page,generated:true}));
        app.appendStudyMaterials(meta.id,{flashcards,quizQuestions});
        if(localMode&&data.summaries.length){
          const previous=JSON.parse(localStorage.getItem(`paldo:ai-summaries:${meta.id}`)||'[]');
          const next=[{id:crypto.randomUUID(),created_at:new Date().toISOString(),result:{summaries:data.summaries}},...previous].slice(0,20);
          localStorage.setItem(`paldo:ai-summaries:${meta.id}`,JSON.stringify(next));
        }
      }else{
        await flushCloud();
        data=await readStudyResponse(await supabase.functions.invoke('generate-study-content',{body:retry.current}),request);
      }
      if(!current())return;
      setStatus('Saving results');
      if(import.meta.env.DEV){await loadExtras();}
      else {await refreshCloud();await loadExtras();}
      if(current()){setResult({...data,requestedType:request.quizType,requestedQuantity:retry.current.quantity,contentType:retry.current.contentType});setStatus('Completed');sessionStorage.removeItem(`paldo:ai:${owner.current||'local'}:${meta.id}`);retry.current=null;}
    }catch(e){if(current()){setError(e.message);setStatus('Error');}}
    finally{flight.current=false;if(current())setBusy(false);}
  }
  useEffect(()=>{try{const saved=JSON.parse(sessionStorage.getItem(`paldo:ai:${owner.current||'local'}:${meta.id}`));if(saved){retry.current=saved;setError('An earlier request may have been interrupted. Retry to retrieve its results without duplicate saves.');}}catch{setError('An earlier AI request could not be restored. Start a new generation.');}},[meta.id]);
  async function addTopic(event){
    event.preventDefault();setError('');
    try{
      if(localMode){
        const topic={id:crypto.randomUUID(),name:topicName.trim(),start_page:Number(start),end_page:Number(end)};
        const next=[...topics,topic].sort((a,b)=>a.start_page-b.start_page);
        localStorage.setItem(`paldo:ai-topics:${meta.id}`,JSON.stringify(next));
        setTopics(next);setTopicId(topic.id);setTopicForm(false);setTopicName('');
        return;
      }
      const pdfId=await databaseId(meta.id,owner.current);
      const {data,error:saveError}=await supabase.from('study_topics').insert({user_id:owner.current,pdf_id:pdfId,name:topicName.trim(),start_page:Number(start),end_page:Number(end)}).select().single();
      if(saveError)throw Error('Topic could not be saved. Check the AI setup and page range.');
      setTopics(p=>[...p,data]);setTopicId(data.id);setTopicForm(false);setTopicName('');
    }catch(e){setError(e.message);}
  }
  return <section id="ai-paldo-assistant" tabIndex={-1} className="card ai-study" aria-label="AI PalDo Assistant">
    <header className="ai-heading">
      <span className="ai-heading-icon" aria-hidden="true"><Sparkles size={24}/></span>
      <div><h2>AI PalDo Assistant</h2>
      <p>Ask Herin AI about this PDF after signing in, or generate study materials with a separate PalDo Gemini key.</p></div>
    </header>
    <HerinAIChat meta={meta} topics={topics} topicId={topicId} setTopicId={setTopicId}/>
    <div className="ai-controls">
      <label className="field">Selected PDF<select className="select" value={meta.id} disabled={busy} onChange={e=>navigate(`/pdfs/${e.target.value}`)}>{app.pdfs.filter(p=>p.kind!=='note').map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label className="field">Class<select className="select" value={meta.classId||''} disabled={busy} onChange={e=>app.updatePdfMeta(meta.id,{classId:e.target.value})}><option value="">No class linked</option>{app.classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label className="field">Topic<select className="select" value={topicId} disabled={busy} onChange={e=>setTopicId(e.target.value)}><option value="">Entire PDF</option>{topics.map(t=><option key={t.id} value={t.id}>{t.name} (pages {t.start_page}–{t.end_page})</option>)}</select></label>
      <label className="field">{quizType==='all'?'Questions per type':'Questions (total)'}<input className="input" type="number" min="1" max="30" value={quantity} disabled={busy} onChange={e=>setQuantity(e.target.value)}/></label>
      <label className="field">Difficulty<select className="select" value={difficulty} disabled={busy} onChange={e=>setDifficulty(e.target.value)}>{['mixed','easy','medium','hard'].map(d=><option key={d} value={d}>{d[0].toUpperCase()+d.slice(1)}</option>)}</select></label>
      <label className="field">Quiz type<select className="select" value={quizType} disabled={busy} onChange={e=>setQuizType(e.target.value)}>{quizTypeOptions.map(({value,label})=><option key={value} value={value}>{label}</option>)}</select></label>
    </div>
    <button className="btn btn-ghost btn-sm" disabled={busy} onClick={()=>setTopicForm(p=>!p)}>Add page-range topic</button>
    {topicForm&&<form className="ai-controls" onSubmit={addTopic}>
      <label className="field">Topic name<input className="input" required maxLength={150} value={topicName} onChange={e=>setTopicName(e.target.value)}/></label>
      <label className="field">First page<input className="input" required type="number" min="1" max={meta.pageCount||9999} value={start} onChange={e=>setStart(e.target.value)}/></label>
      <label className="field">Last page<input className="input" required type="number" min={start} max={meta.pageCount||9999} value={end} onChange={e=>setEnd(e.target.value)}/></label>
      <button className="btn btn-secondary" disabled={busy}>Save topic</button>
    </form>}
    <div className="ai-actions">{[['flashcards','Generate Flashcards'],['quiz','Generate Quiz'],['both','Generate Both'],['summary','Summarize topic']].map(([type,label])=><button className={`btn ${type==='both'?'btn-primary':'btn-secondary'}`} key={type} disabled={busy||meta.status==='processing'||!Number.isInteger(Number(quantity))||quantity<1||quantity>30} onClick={()=>generate(type)}>{label}</button>)}</div>
    <p role="status" aria-live="polite">{busy&&<Loader2 className="ai-spinner" size={16}/>} {meta.status==='processing'&&!busy?'Extracting PDF text':status}{busy?' · Large PDFs may take longer. Results save automatically.':''}</p>
    {error&&<div role="alert"><p>{error}</p>{retry.current&&<button className="btn btn-secondary" disabled={busy} onClick={()=>generate(retry.current.contentType,true)}>Retry AI generation</button>}</div>}
    {result&&<div><p>Saved {result.flashcardCount} flashcards and {result.quizCount} quiz questions.</p>{['quiz','both'].includes(result.contentType)&&(()=>{const allowed=result.requestedType==='all'?Object.keys(quizTypeLabels):[result.requestedType];const counts=Object.fromEntries(allowed.map(type=>[type,result.quiz_questions.filter(q=>q.type===type).length]));const targetTotal=result.requestedQuantity*allowed.length;const fewer=allowed.some(type=>counts[type]<result.requestedQuantity);return fewer?<p role="status">The selected material supported {result.quizCount} of {targetTotal} requested questions.{result.requestedType==='all'?` Counts by type: ${allowed.map(type=>`${quizTypeLabels[type]} ${counts[type]}/${result.requestedQuantity}`).join(', ')}.`:''}</p>:null;})()}<Link className="btn btn-secondary" to={`/flashcards?pdf=${meta.id}`}>Review generated flashcards</Link> <Link className="btn btn-secondary" to={`/quiz?pdf=${meta.id}`}>Start generated quiz</Link></div>}
    {summaries.map(g=><details key={g.id}><summary>Saved summary · {new Date(g.created_at).toLocaleString()}</summary>{g.result.summaries.map((s,i)=><div key={i}><p>Pages {s.pages.join(', ')}</p><p className="ai-summary">{s.text}</p></div>)}</details>)}
  </section>;
}
