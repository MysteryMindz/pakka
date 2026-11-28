import { DEMO_CASE, freshCase, extractAnswer, checkReadiness, timeRemaining } from './core.mjs';

const $ = id => document.getElementById(id);
const STORAGE_KEY = 'pakka-round2-synthetic-case-v1';
const allowedTypes = new Set(['application/pdf', 'image/png', 'image/jpeg']);
const maxUploadBytes = 2 * 1024 * 1024;
const question = 'Which stent brand and size did you use?';

let rules;
let record = restoreCase();
let documents = {};
let activeRecognition = null;
let lastReadyCount = 0;

function restoreCase() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved || typeof saved !== 'object') return freshCase();
    const clean = freshCase();
    for (const key of ['note', 'answer', 'clinician', 'registration']) {
      if (typeof saved[key] === 'string') clean[key] = saved[key].slice(0, 4000);
    }
    clean.answerConfirmed = saved.answerConfirmed === true;
    if (Array.isArray(saved.events)) {
      clean.events = saved.events.filter(event => typeof event?.text === 'string' && typeof event?.at === 'string').slice(-20);
    }
    // Files do not survive reload. Sign-off cannot survive without the attached file.
    clean.signedAt = null;
    return clean;
  } catch {
    return freshCase();
  }
}

function persist() {
  try {
    const { signedAt, ...safeRecord } = record;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(safeRecord));
  } catch {
    setFeedback('signoffFeedback', 'Browser storage is unavailable. This session still works.', 'error');
  }
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function addEvent(text) {
  record.events.push({ at: new Date().toISOString(), text });
  record.events = record.events.slice(-20);
  persist();
}

function invalidateSignoff() {
  if (record.signedAt) {
    record.signedAt = null;
    addEvent('Sign-off cleared after case changed');
  }
}

function setFeedback(id, message, tone = '') {
  const element = $(id);
  element.textContent = message;
  element.className = `input-feedback${tone ? ` ${tone}` : ''}`;
}

function renderCountdown() {
  const remaining = timeRemaining(DEMO_CASE.dischargedAt);
  $('caseCountdown').textContent = remaining.text;
  $('caseCountdown').style.color = remaining.overdue ? '#ffb79f' : '';
}

function statusDescription(item) {
  if (item.status === 'green') return item.evidence.value;
  if (item.status === 'amber') return 'Heard, awaiting doctor confirmation';
  if (item.id === 'stentSticker') return 'A real file must be attached';
  if (item.id === 'stentBrand' || item.id === 'stentSize') return 'Ask the doctor by voice';
  return 'Missing from the dictated note';
}

function renderReadiness(check) {
  const green = check.items.filter(item => item.status === 'green').length;
  $('readyCount').textContent = `${green} / ${check.items.length} ready`;
  $('readinessList').innerHTML = check.items.map(item => {
    const symbol = item.status === 'green' ? '✓' : item.status === 'amber' ? '…' : '!';
    const source = item.status === 'green' && item.evidence?.source
      ? `<small class="source">Source: “${escapeHtml(item.evidence.source)}”</small>` : '';
    return `<div class="readiness-item ${item.status}">
      <span class="status-icon" aria-label="${item.status}">${symbol}</span>
      <div><strong>${escapeHtml(item.label)}</strong><small>${escapeHtml(statusDescription(item))}</small>${source}</div>
    </div>`;
  }).join('');
  if (green > lastReadyCount) {
    $('readyCount').animate?.([
      { transform: 'scale(1)', backgroundColor: '#eaf3ed' },
      { transform: 'scale(1.12)', backgroundColor: '#c6efd4' },
      { transform: 'scale(1)', backgroundColor: '#eaf3ed' }
    ], { duration: 520 });
  }
  lastReadyCount = green;
}

function renderAudit() {
  $('auditList').innerHTML = [...record.events].reverse().slice(0, 7).map(event => {
    const time = new Date(event.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    return `<li><time>${escapeHtml(time)}</time><span>${escapeHtml(event.text)}</span></li>`;
  }).join('');
}

function render() {
  if (!rules) return;
  renderCountdown();
  const check = checkReadiness(rules, record, documents);
  renderReadiness(check);
  renderAudit();
  $('questionState').textContent = record.answerConfirmed ? 'Answer confirmed' : 'Missing detail';
  $('questionState').style.color = record.answerConfirmed ? '#2b8a68' : '';
  $('confirmAnswer').disabled = record.answerConfirmed;
  $('signButton').disabled = !check.complete || Boolean(record.signedAt);
  $('printButton').disabled = !check.complete || !record.signedAt;
  if (record.signedAt) {
    setFeedback('signoffFeedback', `Signed by ${record.clinician} at ${new Date(record.signedAt).toLocaleString('en-IN')}. Ready to print; Mitra still submits in the government portal.`, 'success');
  } else if (!check.complete) {
    setFeedback('signoffFeedback', 'Complete every red or amber check before sign-off.');
  } else {
    setFeedback('signoffFeedback', 'Checks complete. Doctor name and registration number are required.');
  }
}

function updateNote(value) {
  invalidateSignoff();
  record.note = value;
  persist();
  render();
}

function updateAnswer(value) {
  invalidateSignoff();
  record.answer = value;
  record.answerConfirmed = false;
  persist();
  render();
}

function confirmAnswer() {
  const extracted = extractAnswer(record.answer);
  if (!extracted.stentBrand || !extracted.stentSize) {
    setFeedback('answerFeedback', 'Please check the text. Say or type “Brand Xience, size 3 by 18 millimetres.” Never guess a missing value.', 'error');
    return;
  }
  record.answerConfirmed = true;
  invalidateSignoff();
  addEvent('Doctor confirmed stent brand and size from recorded answer');
  setFeedback('answerFeedback', 'Confirmed. The spoken clinical details now pass the rule check.', 'success');
  render();
}

function attachDocument(file) {
  if (!file) return;
  if (!allowedTypes.has(file.type) || file.size > maxUploadBytes || file.size === 0) {
    $('stickerFile').value = '';
    setFeedback('fileFeedback', 'Choose a nonempty PDF, PNG or JPEG under 2 MB.', 'error');
    return;
  }
  invalidateSignoff();
  documents.stentSticker = file;
  $('uploadLabel').textContent = file.name;
  $('removeFile').hidden = false;
  addEvent('Stent sticker file attached; contents not verified');
  setFeedback('fileFeedback', 'File attached for this session. Its clinical contents still need human review.', 'success');
  render();
}

function removeDocument() {
  invalidateSignoff();
  delete documents.stentSticker;
  $('stickerFile').value = '';
  $('uploadLabel').textContent = 'Choose stent sticker';
  $('removeFile').hidden = true;
  addEvent('Stent sticker attachment removed');
  setFeedback('fileFeedback', 'Attachment removed. This check is red again.');
  render();
}

function signRecord() {
  const check = checkReadiness(rules, record, documents);
  if (!check.complete) return;
  const name = $('clinicianInput').value.trim();
  const registration = $('registrationInput').value.trim();
  if (!name || !registration) {
    setFeedback('signoffFeedback', 'Enter both doctor name and registration number.', 'error');
    return;
  }
  record.clinician = name;
  record.registration = registration;
  record.signedAt = new Date().toISOString();
  addEvent(`Clinician signed prepared record: ${name}`);
  render();
}

function printPack() {
  const check = checkReadiness(rules, record, documents);
  if (!check.complete || !record.signedAt) return;
  const items = check.items.map(item => `<li><strong>${escapeHtml(item.label)}:</strong> ${escapeHtml(item.evidence?.value)}<br><span>${escapeHtml(item.evidence?.source || '')}</span></li>`).join('');
  $('printPack').innerHTML = `<h1>Pakka · Prepared claim record</h1>
    <p><strong>Synthetic demonstration case:</strong> ${escapeHtml(DEMO_CASE.id)} · ${escapeHtml(DEMO_CASE.patient)}, age ${DEMO_CASE.age}<br>
    <strong>Package:</strong> ${escapeHtml(DEMO_CASE.packageName)}</p>
    <h2>Doctor's dictated note</h2><p>${escapeHtml(record.note)}</p>
    <h2>Confirmed answer</h2><p>${escapeHtml(record.answer)}</p>
    <h2>Checklist and provenance</h2><ul>${items}</ul>
    <p><strong>Checklist:</strong> ${escapeHtml(rules.id)} / ${escapeHtml(rules.version)}<br><strong>Scope:</strong> ${escapeHtml(rules.scope)}</p>
    <h2>Sign-off</h2><p>${escapeHtml(record.clinician)} · Registration ${escapeHtml(record.registration)} · ${escapeHtml(new Date(record.signedAt).toLocaleString('en-IN'))}</p>
    <p class="warning">Attachment names are recorded, but attachment contents are not embedded or verified in this printout. This is a synthetic prototype, not a government claim or approval.</p>
    <footer>AI-assisted, clinician-verified · This keyless prototype uses deterministic extraction, not a live AI model.</footer>`;
  addEvent('Prepared claim record opened for printing');
  window.print();
}

function speakQuestion() {
  if (!('speechSynthesis' in window)) {
    $('noteVoiceStatus').textContent = 'Audio playback is unavailable in this browser. Read the question shown on screen.';
    return;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(question);
  utterance.lang = 'en-IN';
  utterance.rate = 0.92;
  utterance.onerror = () => setFeedback('answerFeedback', 'Audio playback failed. The question is shown above.', 'error');
  window.speechSynthesis.speak(utterance);
}

function dictate(target) {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const button = target === 'note' ? $('noteMic') : $('answerMic');
  const status = target === 'note' ? $('noteVoiceStatus') : $('answerFeedback');
  if (!SpeechRecognition) {
    status.textContent = 'Browser dictation is unavailable. Dictate with Wispr Flow into the focused field, or type.';
    (target === 'note' ? $('noteInput') : $('answerInput')).focus();
    return;
  }
  if (activeRecognition) activeRecognition.abort();
  const recognition = new SpeechRecognition();
  activeRecognition = recognition;
  recognition.lang = 'en-IN';
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;
  button.classList.add('is-listening');
  status.textContent = 'Listening… speak clearly. Check the text before confirming.';
  recognition.onresult = event => {
    const transcript = event.results[0]?.[0]?.transcript || '';
    const field = target === 'note' ? $('noteInput') : $('answerInput');
    field.value = transcript;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    status.textContent = 'Heard. Review and correct any names or numbers.';
    field.focus();
  };
  recognition.onerror = () => { status.textContent = 'Could not hear clearly. Try again, use Wispr Flow, or type the answer.'; };
  recognition.onend = () => { button.classList.remove('is-listening'); activeRecognition = null; };
  try { recognition.start(); } catch { button.classList.remove('is-listening'); status.textContent = 'Microphone could not start. Use Wispr Flow or type.'; }
}

function resetCase() {
  activeRecognition?.abort();
  window.speechSynthesis?.cancel();
  record = freshCase();
  documents = {};
  localStorage.removeItem(STORAGE_KEY);
  $('noteInput').value = record.note;
  $('answerInput').value = '';
  $('clinicianInput').value = '';
  $('registrationInput').value = '';
  $('stickerFile').value = '';
  $('uploadLabel').textContent = 'Choose stent sticker';
  $('removeFile').hidden = true;
  setFeedback('answerFeedback', 'The clinical item stays red until the doctor confirms the recorded words.');
  setFeedback('fileFeedback', 'Attachment presence is checked; document contents are not verified by this prototype.');
  render();
}

function bindEvents() {
  $('noteInput').addEventListener('input', event => updateNote(event.target.value));
  $('noteInput').addEventListener('change', () => addEvent('Doctor note edited'));
  $('answerInput').addEventListener('input', event => updateAnswer(event.target.value));
  $('confirmAnswer').addEventListener('click', confirmAnswer);
  $('stickerFile').addEventListener('change', event => attachDocument(event.target.files[0]));
  $('removeFile').addEventListener('click', removeDocument);
  $('signButton').addEventListener('click', signRecord);
  $('printButton').addEventListener('click', printPack);
  $('speakQuestion').addEventListener('click', speakQuestion);
  $('noteMic').addEventListener('click', () => dictate('note'));
  $('answerMic').addEventListener('click', () => dictate('answer'));
  $('resetButton').addEventListener('click', resetCase);
  $('clinicianInput').addEventListener('input', invalidateSignoff);
  $('registrationInput').addEventListener('input', invalidateSignoff);
}

async function start() {
  try {
    const response = await fetch('/rules/angioplasty.json');
    if (!response.ok) throw new Error(`Rulebook HTTP ${response.status}`);
    rules = await response.json();
    $('ruleSource').textContent = `${rules.source} · ${rules.version}`;
    $('ruleScope').textContent = rules.scope;
    $('ruleLink').href = rules.sourceUrl;
    $('noteInput').value = record.note;
    $('answerInput').value = record.answer;
    $('clinicianInput').value = record.clinician;
    $('registrationInput').value = record.registration;
    bindEvents();
    render();
    setInterval(renderCountdown, 60_000);
  } catch {
    $('ruleSource').textContent = 'Rulebook unavailable. Refresh the page; checks and sign-off are disabled.';
    $('noteInput').disabled = true;
    $('answerInput').disabled = true;
    $('confirmAnswer').disabled = true;
    $('signButton').disabled = true;
  }
}

start();
