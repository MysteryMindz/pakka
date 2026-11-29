'use client';

import { useEffect, useState } from 'react';
import { answerHospitalQuestion, type HospitalAnswer } from '@/domain/hospital-answers';

type Recognition = {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: { [index: number]: { [index: number]: { transcript: string } } } }) => void) | null;
  onerror: (() => void) | null;
  start: () => void;
};
type VoiceWindow = Window & typeof globalThis & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

export default function AskHospital() {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<HospitalAnswer | null>(null);
  const [micAvailable, setMicAvailable] = useState(false);
  const [speechAvailable, setSpeechAvailable] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const voiceWindow = window as VoiceWindow;
    setMicAvailable(Boolean(voiceWindow.SpeechRecognition || voiceWindow.webkitSpeechRecognition));
    setSpeechAvailable('speechSynthesis' in window && 'SpeechSynthesisUtterance' in window);
    return () => { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); };
  }, []);

  function listen() {
    const voiceWindow = window as VoiceWindow;
    const Constructor = voiceWindow.SpeechRecognition || voiceWindow.webkitSpeechRecognition;
    if (!Constructor) { setMessage('Microphone recognition is unavailable. Type your question.'); return; }
    const recognition = new Constructor();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.onresult = event => {
      setQuestion(event.results[0]?.[0]?.transcript ?? '');
      setAnswer(null);
      setMessage('Review the recognized question, then request an answer.');
    };
    recognition.onerror = () => setMessage('Could not hear clearly. Try again or type your question.');
    try { recognition.start(); setMessage('Listening for your question…'); }
    catch { setMessage('Microphone could not start. Type your question.'); }
  }

  function speak() {
    if (!answer || !('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) {
      setMessage('Speech playback is unavailable. Read the answer on screen.'); return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(answer.text);
    utterance.lang = 'en-IN';
    utterance.rate = 0.85;
    utterance.onerror = () => setMessage('Speech playback failed. The answer remains visible.');
    window.speechSynthesis.speak(utterance);
  }

  function answerQuestion() {
    if (!question.trim()) { setMessage('Please ask one question.'); return; }
    setAnswer(answerHospitalQuestion(question.trim()));
    setMessage('Answer checked against the synthetic hospital information.');
  }

  return <section className="panel" aria-labelledby="ask-heading">
    <h2 id="ask-heading">What do you need to know?</h2>
    <button type="button" onClick={listen} disabled={!micAvailable}>Speak my question</button>
    <label htmlFor="hospital-question" className="field-label">Ask in your own words</label>
    <textarea id="hospital-question" rows={3} value={question} onChange={event => { setQuestion(event.target.value); setAnswer(null); }} placeholder="For example: Where is the pharmacy?" />
    <button type="button" onClick={answerQuestion}>Get answer</button>
    <p role="status">{message}</p>
    {answer && <div className="fact-box">
      <h2>{answer.kind === 'found' ? 'From demo hospital information' : 'Ask a person'}</h2>
      <p className="care-text">{answer.text}</p>
      {answer.sourceId && <p>Source: {answer.sourceId} · {answer.sourceVersion}</p>}
      <button type="button" onClick={speak} disabled={!speechAvailable}>Hear answer aloud</button>
    </div>}
  </section>;
}
