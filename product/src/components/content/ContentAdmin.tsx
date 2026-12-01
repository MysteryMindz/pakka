'use client';

// Admin → Hospital content (contract C2–C5, C10): the hospital's own details, rooms, departments and Ask answers.
// Every change is a draft; publishing makes it live for patients and the queue. Real mode needs a second admin.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { getConfig, getLanguages, type LanguageInfo } from '@/lib/client/api';
import { authRedirect } from '@/lib/client/auth-api';
import {
  ContentError, contentKinds, contentOverview, discardDraft, getKind, kindTitle, publishDraft, saveDraft, startDraft,
  type ContentData, type ContentKind, type ContentOverview, type KindState, type LocalText, type RoomData,
} from '@/lib/client/content-api';
import { AnswersEditor, DepartmentsEditor, HospitalEditor, RoomsEditor, SchemesEditor } from './editors';

const when = (iso?: string | null) => iso ? new Date(iso).toLocaleString() : '';
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong.';

function resolve(text: LocalText | undefined, code: string): { text: string; draft: boolean; fallback: boolean } {
  const own = text?.[code];
  if (own?.text) return { text: own.text, draft: own.status !== 'reviewed', fallback: false };
  const english = text?.en;
  return { text: english?.text ?? '', draft: english?.status !== 'reviewed', fallback: code !== 'en' };
}

/** What a patient would see in one language, from the draft (contract C6 resolution rules). */
function Preview<K extends ContentKind>({ kind, data, language, rooms }: { kind: K; data: ContentData[K]; language: LanguageInfo; rooms: RoomData[] }) {
  const Text = ({ value }: { value: LocalText | undefined }) => {
    const shown = resolve(value, language.code);
    return <span lang={shown.fallback ? 'en' : language.bcp47}>{shown.text || <em>(empty)</em>}
      {shown.draft && <span className="draft-badge">draft</span>}{shown.fallback && <span className="hint"> (English)</span>}</span>;
  };
  if (kind === 'hospital') {
    const hospital = data as ContentData['hospital'];
    return <dl className="preview-list">{(['name', 'address', 'helpDesk', 'emergencyEntrance', 'openingHours'] as const).map(key =>
      <div key={key}><dt>{key}</dt><dd><Text value={hospital[key]} /></dd></div>)}</dl>;
  }
  if (kind === 'rooms') return <ul className="preview-list">{(data as RoomData[]).map((room, index) =>
    <li key={index}><strong><Text value={room.name} /></strong> · {room.floor}<br /><Text value={room.directions} /></li>)}</ul>;
  if (kind === 'departments') return <ul className="preview-list">{(data as ContentData['departments']).map((department, index) =>
    <li key={index}><strong>{department.code}</strong> · <Text value={department.name} /> · <Text value={rooms.find(room => room.id === department.roomId)?.name} /></li>)}</ul>;
  if (kind === 'schemes') return <ul className="preview-list">{(data as ContentData['schemes']).map((scheme, index) =>
    <li key={index}><strong><Text value={scheme.name} /></strong><br /><Text value={scheme.summary} /><br /><em>Bring:</em> <Text value={scheme.documents} /></li>)}</ul>;
  return <ul className="preview-list">{(data as ContentData['answers']).map((answer, index) =>
    <li key={index}><em>“{(answer.questions[language.code]?.[0] ?? answer.questions.en?.[0]) || '…'}”</em><br /><Text value={answer.answer} /></li>)}</ul>;
}

/** A plain list of what the draft changes compared with the published version, item by item. */
function changes(kind: ContentKind, draft: unknown, published: unknown): string[] {
  if (!published) return ['Everything (nothing published yet).'];
  if (kind === 'hospital') {
    const d = draft as Record<string, unknown>, p = published as Record<string, unknown>;
    return Object.keys({ ...d, ...p }).filter(key => JSON.stringify(d[key]) !== JSON.stringify(p[key])).map(key => `Changed: ${key}`);
  }
  const keyOf = (item: Record<string, unknown>) => String(item.id ?? item.code ?? '');
  const before = new Map((published as Record<string, unknown>[]).map(item => [keyOf(item), item]));
  const after = new Map((draft as Record<string, unknown>[]).map(item => [keyOf(item), item]));
  const list: string[] = [];
  for (const [key, item] of after) {
    if (!before.has(key)) list.push(`Added: ${key || '(no id yet)'}`);
    else if (JSON.stringify(before.get(key)) !== JSON.stringify(item)) list.push(`Changed: ${key}`);
  }
  for (const key of before.keys()) if (!after.has(key)) list.push(`Removed: ${key}`);
  return list;
}

function KindWorkspace({ kind, languages, realMode, onChanged }: { kind: ContentKind; languages: LanguageInfo[]; realMode: boolean; onChanged: () => void }) {
  const [state, setState] = useState<KindState | null>(null);
  const [data, setData] = useState<ContentData[ContentKind] | null>(null);
  const [rooms, setRooms] = useState<RoomData[]>([]);
  const [dirty, setDirty] = useState(false);
  const [note, setNote] = useState('');
  const [previewLanguage, setPreviewLanguage] = useState('en');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await getKind(kind);
      setState(next);
      setData(next.draft ? structuredClone(next.draft.data) : null);
      setDirty(false);
      if (kind === 'departments' || kind === 'answers') {
        const roomState = await getKind('rooms');
        setRooms((roomState.draft?.data ?? roomState.published?.data ?? []) as RoomData[]);
      }
    } catch (error) { const target = authRedirect(error); if (target) window.location.assign(target); else setMessage(errorText(error)); }
  }, [kind]);
  useEffect(() => { void load(); setMessage(null); }, [load]);

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true); setMessage(null);
    try { await action(); setMessage(done); await load(); onChanged(); }
    catch (error) {
      if (error instanceof ContentError && error.reason === 'draft_changed') setMessage('Another admin saved this draft after you opened it. Their version is now shown; re-apply your changes.');
      else if (error instanceof ContentError && error.reason === 'second_admin_required') setMessage('A second admin must approve this: in real mode the person who wrote or last edited a draft cannot publish it.');
      else if (error instanceof ContentError && error.reason === 'missing_reference') setMessage('This points to rooms that are not published yet. Publish the rooms first.');
      else if (error instanceof ContentError && error.reason === 'invalid') setMessage('Fix the errors marked in red before publishing.');
      else setMessage(errorText(error));
      if (error instanceof ContentError && (error.reason === 'draft_changed' || error.reason === 'invalid')) await load();
    } finally { setBusy(false); }
  }

  const draft = state?.draft ?? null;
  const errors = draft?.validation.errors ?? [], warnings = draft?.validation.warnings ?? [];
  const publishedIds = useMemo(() => new Set(kind === 'rooms' ? ((state?.published?.data ?? []) as RoomData[]).map(room => room.id) : []), [kind, state]);
  const list = useMemo(() => (draft && data ? changes(kind, data, state?.published?.data ?? null) : []), [kind, data, draft, state]);
  const common = { languages, errors: dirty ? [] : errors, warnings: dirty ? [] : warnings };
  const edit = (next: ContentData[ContentKind]) => { setData(next); setDirty(true); };
  const preview = languages.find(language => language.code === previewLanguage) ?? languages[0];

  if (!state) return message
    ? <section className="panel"><p role="alert">{message}</p><button type="button" onClick={() => { setMessage(null); void load(); }}>Retry content</button></section>
    : <p aria-busy="true">Loading…</p>;
  return <section className="panel content-workspace" aria-label={kindTitle[kind]}>
    <h2>{kindTitle[kind]}</h2>
    <p className="hint">
      {state.published ? <>Live: version {state.published.version}{state.published.fictional ? ' (fictional sample content)' : ''}, published {when(state.published.publishedAt)} by {state.published.publishedBy.name}
        {state.published.approvedBy && state.published.approvedBy.id !== state.published.publishedBy.id ? `, approved by ${state.published.approvedBy.name}` : ''}.</>
        : 'Nothing published yet.'}
    </p>

    {!draft ? <div className="button-row">
      <button type="button" disabled={busy || !state.published} onClick={() => void run(() => startDraft(kind, 'published'), 'Draft started from the live version.')}>Edit (start a draft from the live version)</button>
      <button type="button" className="ghost-button" disabled={busy} onClick={() => void run(() => startDraft(kind, 'empty'), 'Empty draft started.')}>Start from empty</button>
    </div> : <>
      <p className="hint">Draft version {draft.version}, last saved {when(draft.updatedAt)} by {draft.updatedBy.name}. Patients don&apos;t see it until it&apos;s published.</p>
      {data && kind === 'hospital' && <HospitalEditor data={data as ContentData['hospital']} onChange={edit} {...common} />}
      {data && kind === 'rooms' && <RoomsEditor data={data as ContentData['rooms']} onChange={edit} publishedIds={publishedIds} {...common} />}
      {data && kind === 'departments' && <DepartmentsEditor data={data as ContentData['departments']} onChange={edit} rooms={rooms} {...common} />}
      {data && kind === 'answers' && <AnswersEditor data={data as ContentData['answers']} onChange={edit} rooms={rooms} {...common} />}
      {data && kind === 'schemes' && <SchemesEditor data={data as ContentData['schemes']} onChange={edit} {...common} />}

      <div className="sticky-actions">
        <button type="button" disabled={busy || !dirty || !data} onClick={() => void run(() => saveDraft(kind, data!, draft.updatedAt), 'Draft saved.')}>Save draft</button>
        <span className="hint">{dirty ? 'Unsaved changes.' : `${errors.length} error${errors.length === 1 ? '' : 's'}, ${warnings.length} warning${warnings.length === 1 ? '' : 's'}.`}</span>
        <button type="button" className="ghost-button" disabled={busy} onClick={() => { if (window.confirm('Discard this draft? The live version stays as it is.')) void run(() => discardDraft(kind), 'Draft discarded.'); }}>Discard draft</button>
      </div>

      <details className="fact-box">
        <summary>Preview as a patient</summary>
        <div className="lang-tabs">{languages.map(language => <button key={language.code} type="button" className={previewLanguage === language.code ? 'lang-tab on' : 'lang-tab'}
          onClick={() => setPreviewLanguage(language.code)}><span lang={language.bcp47}>{language.nativeName}</span></button>)}</div>
        {data && preview && <Preview kind={kind} data={data} language={preview} rooms={rooms} />}
      </details>

      <div className="fact-box">
        <h3>Publish</h3>
        <ul className="change-list">{list.length ? list.map(item => <li key={item}>{item}</li>) : <li>No changes from the live version.</li>}</ul>
        <label className="field-label" htmlFor={`note-${kind}`}>Note for the history (optional)</label>
        <input id={`note-${kind}`} type="text" maxLength={200} value={note} onChange={event => setNote(event.target.value)} placeholder="For example: added the new X-ray room" />
        {realMode && <p className="hint">In real mode a second admin must publish: not the person who wrote or last edited this draft.</p>}
        <button type="button" disabled={busy || dirty || errors.length > 0} onClick={() => void run(() => publishDraft(kind, draft.updatedAt, note.trim()), 'Published. Patients and the queue now use this version.').then(() => setNote(''))}>Publish</button>
        {dirty && <p className="hint">Save the draft before publishing.</p>}
      </div>
    </>}

    {state.history.length > 0 && <details className="fact-box"><summary>Earlier versions</summary>
      <ul>{state.history.map(item => <li key={item.version}>Version {item.version}{item.fictional ? ' (fictional sample)' : ''} · {when(item.publishedAt)} · {item.publishedBy.name}{item.note ? ` · “${item.note}”` : ''}</li>)}</ul>
    </details>}
    {message && <p role="status" className="notice">{message}</p>}
  </section>;
}

export default function ContentAdmin() {
  const [overview, setOverview] = useState<ContentOverview | null>(null);
  const [languages, setLanguages] = useState<LanguageInfo[]>([]);
  const [realMode, setRealMode] = useState(false);
  const [kind, setKind] = useState<ContentKind>('hospital');
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try { setOverview(await contentOverview()); setError(null); }
    catch (caught) { const target = authRedirect(caught); if (target) window.location.assign(target); else setError(errorText(caught)); }
  }, []);
  const loadSettings = useCallback(async () => {
    try {
      const [result, config] = await Promise.all([getLanguages(), getConfig()]);
      setLanguages(result.languages); setRealMode(config.dataMode === 'real'); setError(null);
    } catch (caught) { setError(errorText(caught)); }
  }, []);
  useEffect(() => { void refresh(); void loadSettings(); }, [refresh, loadSettings]);

  return <div className="content-admin">
    {error && <div><p role="alert" className="turn-error">{error}</p><button type="button" onClick={() => { void refresh(); void loadSettings(); }}>Retry settings</button></div>}
    {overview?.fictionalBlocker && <p className="review-notice" role="note">Some content is still the fictional sample. Real mode stays off until every kind below has the hospital&apos;s own published content, each approved by a second admin (not its author).</p>}
    <p className="hint">New or changed text is saved as a draft translation first. Mark it reviewed (with who checked it) in a later save, once the words are final.</p>
    <div className="content-kinds" role="tablist" aria-label="Content">
      {contentKinds.map(item => {
        const row = overview?.kinds.find(entry => entry.kind === item);
        return <button key={item} type="button" role="tab" aria-selected={kind === item} className={kind === item ? 'content-kind on' : 'content-kind'} onClick={() => setKind(item)}>
          <strong>{kindTitle[item]}</strong>
          <span className="hint">{!row?.published ? 'Not published' : row.published.fictional ? 'Fictional sample live' : `Live v${row.published.version}`}
            {row?.draft ? ` · draft (${row.draft.errors} error${row.draft.errors === 1 ? '' : 's'})` : ''}</span>
        </button>;
      })}
    </div>
    {languages.length > 0 && <KindWorkspace key={kind} kind={kind} languages={languages} realMode={realMode} onChanged={() => void refresh()} />}
  </div>;
}
