import { cloudActive, cloudRead, cloudWrite } from './cloudStore';
// Supabase workspace access, with legacy local storage retained for explicit import.
// Every read is defensive: bad/missing JSON never crashes the app, it just
// falls back to an empty collection so a fresh visitor sees empty states.

const KEYS = {
  classes: 'paldo:classes',
  pdfs: 'paldo:pdfs',
  notes: 'paldo:notes',
  highlights: 'paldo:highlights',
  settings: 'paldo:settings',
  extractedTexts: 'paldo:extractedTexts',
  study: 'paldo:study',
  quizSession:'paldo:quizSession',
  assignments:'paldo:assignments',
  reminders:'paldo:reminders',
};

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function validateValue(value, fallback) {
  if (Array.isArray(fallback)) {
    return Array.isArray(value) ? value.filter(isRecord) : fallback;
  }
  return isRecord(value) ? value : fallback;
}

function read(key, fallback) {
  if (cloudActive()) return validateValue(cloudRead(Object.keys(KEYS).find(k=>KEYS[k]===key),fallback),fallback);
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return validateValue(JSON.parse(raw),fallback);
  } catch {
    return fallback;
  }
}

function write(key, value) {
  if (cloudActive()) return cloudWrite(Object.keys(KEYS).find(k=>KEYS[k]===key),value);
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    window.dispatchEvent(new Event("paldo-storage-error"));
    return false;
  }
}

export const storage = {
  KEYS,
  getReminders:()=>read(KEYS.reminders,{}),
  setReminders:v=>write(KEYS.reminders,v),
  getQuizSession:()=>read(KEYS.quizSession,{source:'',type:'',index:0,answer:'',status:null,score:0}),
  setQuizSession:v=>write(KEYS.quizSession,v),
  getAssignments:()=>read(KEYS.assignments,[]),
  setAssignments:v=>write(KEYS.assignments,v),
  getStudy: () => {
    const data = read(KEYS.study, { flashcards: [], quizQuestions: [] });
    return {
      flashcards: Array.isArray(data.flashcards) ? data.flashcards.filter(isRecord) : [],
      quizQuestions: Array.isArray(data.quizQuestions) ? data.quizQuestions.filter(isRecord) : [],
    };
  },
  setStudy: (v) => write(KEYS.study, v),
  getClasses: () => read(KEYS.classes, []),
  setClasses: (v) => write(KEYS.classes, v),

  getPdfs: () => read(KEYS.pdfs, []),
  setPdfs: (v) => write(KEYS.pdfs, v),

  getNotes: () => read(KEYS.notes, {}),
  setNotes: (v) => write(KEYS.notes, v),

  getHighlights: () => read(KEYS.highlights, {}),
  setHighlights: (v) => write(KEYS.highlights, v),

  // Immutable snapshot of extracted text per PDF, used as the stable
  // coordinate system for highlight offsets even after the user edits
  // their own editable notes copy.
  getExtractedTexts: () => read(KEYS.extractedTexts, {}),
  setExtractedTexts: (v) => write(KEYS.extractedTexts, v),

  getSettings: () =>
    ({ notificationsEnabled: false, reminderMinutes: 15, permissionAsked: false, mode: 'system', theme: 'ocean', displayName: '', ...read(KEYS.settings, {}) }),
  setSettings: (v) => write(KEYS.settings, v),

  exportAll: () => ({
    classes: read(KEYS.classes, []),
    pdfsMeta: read(KEYS.pdfs, []),
    notes: read(KEYS.notes, {}),
    highlights: read(KEYS.highlights, {}),
    extractedTexts: read(KEYS.extractedTexts, {}),
    settings: read(KEYS.settings, {}),
    study: storage.getStudy(),
    quizSession:storage.getQuizSession(),
    assignments:storage.getAssignments(),
    reminders:storage.getReminders(),
    exportedAt: new Date().toISOString(),
  }),

  clearAll: () => {
    if (cloudActive()) { for (const [key,value] of Object.entries({classes:[],pdfs:[],notes:{},highlights:{},extractedTexts:{},settings:{},study:{flashcards:[],quizQuestions:[]},quizSession:{},assignments:[],reminders:{}})) cloudWrite(key,value); return; }
    Object.values(KEYS).forEach((k) => localStorage.removeItem(k));
  },
};

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}
