'use client';

import type { LanguageInfo } from '@/lib/client/api';
import { indianStates } from '@/lib/client/scheme-api';
import { emptyText, roomServices, type SchemeData, type AnswerData, type DepartmentData, type HospitalData, type Issue, type LocalText, type RoomData } from '@/lib/client/content-api';
import { Issues, issuesAt, LocalTextField, NumberField, PhraseListField } from './fields';

interface Common { languages: LanguageInfo[]; errors: Issue[]; warnings: Issue[]; }
const codes = (languages: LanguageInfo[]) => languages.map(language => language.code);
const englishOf = (text: LocalText | undefined) => text?.en?.text?.trim() || '(no English name yet)';

function move<T>(list: T[], index: number, by: number): T[] {
  const target = index + by;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

function RowTools({ index, count, onMove, onRemove, label }: { index: number; count: number; onMove: (by: number) => void; onRemove: () => void; label: string }) {
  return <div className="row-tools">
    <button type="button" className="secondary-button" aria-label={`Move ${label} up`} disabled={index === 0} onClick={() => onMove(-1)}>↑</button>
    <button type="button" className="secondary-button" aria-label={`Move ${label} down`} disabled={index === count - 1} onClick={() => onMove(1)}>↓</button>
    <button type="button" className="secondary-button" onClick={onRemove}>Remove</button>
  </div>;
}

export function HospitalEditor({ data, onChange, ...common }: Common & { data: HospitalData; onChange: (next: HospitalData) => void }) {
  const field = (key: Exclude<keyof HospitalData, 'phone'>, label: string, multiline = false) =>
    <LocalTextField label={label} value={data[key]} path={key} multiline={multiline} {...common} onChange={value => onChange({ ...data, [key]: value })} />;
  return <div className="content-editor">
    {field('name', 'Hospital name')}
    {field('address', 'Address', true)}
    {field('helpDesk', 'Help desk (where and when)', true)}
    {field('emergencyEntrance', 'Emergency entrance (how to find it)', true)}
    {field('openingHours', 'OPD opening hours', true)}
    <label className="field-label" htmlFor="hospital-phone">Phone (optional)</label>
    <input id="hospital-phone" type="text" value={data.phone ?? ''} onChange={event => onChange({ ...data, phone: event.target.value || null })} />
    <Issues errors={issuesAt(common.errors, 'phone')} warnings={[]} />
  </div>;
}

export function RoomsEditor({ data, onChange, publishedIds, ...common }: Common & { data: RoomData[]; onChange: (next: RoomData[]) => void; publishedIds: Set<string> }) {
  const update = (index: number, room: RoomData) => onChange(data.map((item, at) => at === index ? room : item));
  return <div className="content-editor">
    {data.map((room, index) => <section key={index} className="content-item" aria-label={`Room ${englishOf(room.name)}`}>
      <div className="content-item-head">
        <label>Room id <input type="text" value={room.id} spellCheck={false} disabled={publishedIds.has(room.id)}
          onChange={event => update(index, { ...room, id: event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} /></label>
        {publishedIds.has(room.id) && <span className="hint">Published ids can&apos;t change: departments point to them.</span>}
        <RowTools index={index} count={data.length} label={englishOf(room.name)} onMove={by => onChange(move(data, index, by))} onRemove={() => onChange(data.filter((_, at) => at !== index))} />
      </div>
      <Issues errors={issuesAt(common.errors, `${index}.id`)} warnings={[]} />
      <LocalTextField label="Room name" value={room.name} path={`${index}.name`} {...common} onChange={name => update(index, { ...room, name })} />
      <label className="field-label">Floor <input type="text" value={room.floor} onChange={event => update(index, { ...room, floor: event.target.value })} /></label>
      <LocalTextField label="Directions from the main entrance" value={room.directions} path={`${index}.directions`} multiline {...common} onChange={directions => update(index, { ...room, directions })} />
      <fieldset className="services-pick">
        <legend>Services in this room (the patient guide sends patients here)</legend>
        {roomServices.map(service => <label key={service.value}><input type="checkbox" checked={(room.services ?? []).includes(service.value)}
          onChange={event => update(index, { ...room, services: event.target.checked ? [...(room.services ?? []), service.value] : (room.services ?? []).filter(item => item !== service.value) })} /> {service.label}</label>)}
        <Issues errors={issuesAt(common.errors, `${index}.services`)} warnings={issuesAt(common.warnings, `${index}.services`)} />
      </fieldset>
    </section>)}
    <button type="button" className="secondary-button" onClick={() => onChange([...data, { id: '', name: emptyText(codes(common.languages)), floor: '', directions: emptyText(codes(common.languages)), services: [] }])}>Add a room</button>
  </div>;
}

export function DepartmentsEditor({ data, onChange, rooms, ...common }: Common & { data: DepartmentData[]; onChange: (next: DepartmentData[]) => void; rooms: RoomData[] }) {
  const update = (index: number, department: DepartmentData) => onChange(data.map((item, at) => at === index ? department : item));
  const blankKeywords = () => Object.fromEntries(codes(common.languages).map(code => [code, [] as string[]]));
  return <div className="content-editor">
    <p className="hint">Registration sends a patient to the first department whose age rule fits, then by keywords in their language or English, otherwise to the fallback department. Minutes and doctors on duty drive the wait estimate.</p>
    {data.map((department, index) => <section key={index} className="content-item" aria-label={`Department ${englishOf(department.name)}`}>
      <div className="content-item-head">
        <label>Code <input type="text" maxLength={4} value={department.code} className="code-input"
          onChange={event => update(index, { ...department, code: event.target.value.toUpperCase().replace(/[^A-Z]/g, '') })} /></label>
        <label className="fallback-pick"><input type="radio" name="fallback-department" checked={department.fallback}
          onChange={() => onChange(data.map((item, at) => ({ ...item, fallback: at === index })))} /> Fallback (when nothing matches)</label>
        <RowTools index={index} count={data.length} label={englishOf(department.name)} onMove={by => onChange(move(data, index, by))} onRemove={() => onChange(data.filter((_, at) => at !== index))} />
      </div>
      <Issues errors={issuesAt(common.errors, `${index}.code`).concat(issuesAt(common.errors, `${index}.fallback`))} warnings={[]} />
      <LocalTextField label="Department name" value={department.name} path={`${index}.name`} {...common} onChange={name => update(index, { ...department, name })} />
      <div className="number-row">
        <label className="number-field">Room
          <select value={department.roomId} onChange={event => update(index, { ...department, roomId: event.target.value })}>
            <option value="">Choose a room</option>
            {rooms.map(room => <option key={room.id} value={room.id}>{englishOf(room.name)} ({room.id})</option>)}
          </select>
          <Issues errors={issuesAt(common.errors, `${index}.roomId`)} warnings={[]} />
        </label>
        <NumberField label="Average minutes per patient" min={1} max={120} value={department.avgMinutesPerPatient} path={`${index}.avgMinutesPerPatient`} errors={common.errors}
          onChange={value => update(index, { ...department, avgMinutesPerPatient: value })} />
        <NumberField label="Doctors on duty" min={0} max={50} value={department.doctorsOnDuty} path={`${index}.doctorsOnDuty`} errors={common.errors}
          onChange={value => update(index, { ...department, doctorsOnDuty: value })} />
      </div>
      <div className="number-row">
        <label className="number-field">Age rule
          <select value={department.ageRule?.maxAge !== undefined ? 'max' : department.ageRule?.minAge !== undefined ? 'min' : 'none'}
            onChange={event => update(index, { ...department, ageRule: event.target.value === 'max' ? { maxAge: 11 } : event.target.value === 'min' ? { minAge: 60 } : null })}>
            <option value="none">None</option><option value="max">Up to an age</option><option value="min">From an age</option>
          </select>
        </label>
        {department.ageRule && <NumberField label={department.ageRule.maxAge !== undefined ? 'Up to age (inclusive)' : 'From age (inclusive)'} min={0} max={120}
          value={(department.ageRule.maxAge ?? department.ageRule.minAge)!} path={`${index}.ageRule`} errors={common.errors}
          onChange={value => update(index, { ...department, ageRule: department.ageRule!.maxAge !== undefined ? { maxAge: value } : { minAge: value } })} />}
      </div>
      {!department.fallback && <PhraseListField label="Routing keywords" value={department.keywords} path={`${index}.keywords`} {...common}
        hint="Words a patient might use for this department's problems, for example fever, cough." onChange={keywords => update(index, { ...department, keywords })} />}
    </section>)}
    <button type="button" className="secondary-button" onClick={() => onChange([...data, { code: '', name: emptyText(codes(common.languages)), roomId: '', avgMinutesPerPatient: 6, doctorsOnDuty: 1, keywords: blankKeywords(), ageRule: null, fallback: data.length === 0 }])}>Add a department</button>
  </div>;
}

export function AnswersEditor({ data, onChange, rooms, ...common }: Common & { data: AnswerData[]; onChange: (next: AnswerData[]) => void; rooms: RoomData[] }) {
  const update = (index: number, answer: AnswerData) => onChange(data.map((item, at) => at === index ? answer : item));
  return <div className="content-editor">
    <p className="hint">What patients can ask at the kiosk: where things are and how the hospital works. Keep answers non-clinical; medical questions go to staff.</p>
    {data.map((answer, index) => <section key={index} className="content-item" aria-label={`Answer ${answer.id || index + 1}`}>
      <div className="content-item-head">
        <label>Answer id <input type="text" value={answer.id} spellCheck={false} onChange={event => update(index, { ...answer, id: event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} /></label>
        <RowTools index={index} count={data.length} label={answer.id || `answer ${index + 1}`} onMove={by => onChange(move(data, index, by))} onRemove={() => onChange(data.filter((_, at) => at !== index))} />
      </div>
      <Issues errors={issuesAt(common.errors, `${index}.id`)} warnings={[]} />
      <PhraseListField label="Questions patients ask" value={answer.questions} path={`${index}.questions`} {...common}
        hint="At least one English phrase, for example: where is the pharmacy, medicine counter." onChange={questions => update(index, { ...answer, questions })} />
      <LocalTextField label="Answer" value={answer.answer} path={`${index}.answer`} multiline {...common} onChange={value => update(index, { ...answer, answer: value })} />
      <label className="field-label">Show directions to (optional)
        <select value={answer.roomId ?? ''} onChange={event => update(index, { ...answer, roomId: event.target.value || null })}>
          <option value="">No room</option>
          {rooms.map(room => <option key={room.id} value={room.id}>{englishOf(room.name)} ({room.id})</option>)}
        </select>
      </label>
    </section>)}
    <button type="button" className="secondary-button" onClick={() => onChange([...data, { id: '', questions: Object.fromEntries(codes(common.languages).map(code => [code, []])), answer: emptyText(codes(common.languages)), roomId: null }])}>Add an answer</button>
  </div>;
}

const schemeQuestions = [
  { question: 'ayushmanCard', label: 'Has an Ayushman (PM-JAY) card' }, { question: 'rationCard', label: 'Has a ration card' },
  { question: 'age70', label: 'Is 70 or older (from the registered age)' },
] as const;

export function SchemesEditor({ data, onChange, ...common }: Common & { data: SchemeData[]; onChange: (next: SchemeData[]) => void }) {
  const update = (index: number, scheme: SchemeData) => onChange(data.map((item, at) => at === index ? scheme : item));
  const blank = (): SchemeData => ({ id: '', name: emptyText(codes(common.languages)), summary: emptyText(codes(common.languages)),
    documents: emptyText(codes(common.languages)), appliesTo: [], match: { anyOf: [] }, states: [], source: { title: '', url: 'https://' }, lastCheckedOn: '' });
  return <div className="content-editor">
    <p className="hint">Schemes patients may ask about. Pakka shows them only as &ldquo;might apply&rdquo; and always says the desk will check the official portal. Give every scheme its official source and the date you last checked it: rules change.</p>
    {data.map((scheme, index) => <section key={index} className="content-item" aria-label={`Scheme ${scheme.id || index + 1}`}>
      <div className="content-item-head">
        <label>Scheme id <input type="text" value={scheme.id} spellCheck={false} onChange={event => update(index, { ...scheme, id: event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} /></label>
        <RowTools index={index} count={data.length} label={scheme.id || `scheme ${index + 1}`} onMove={by => onChange(move(data, index, by))} onRemove={() => onChange(data.filter((_, at) => at !== index))} />
      </div>
      <Issues errors={issuesAt(common.errors, `${index}.id`)} warnings={[]} />
      <LocalTextField label="Scheme name" value={scheme.name} path={`${index}.name`} {...common} onChange={name => update(index, { ...scheme, name })} />
      <LocalTextField label="What it helps with (one or two plain sentences)" value={scheme.summary} path={`${index}.summary`} multiline {...common} onChange={summary => update(index, { ...scheme, summary })} />
      <LocalTextField label="Documents to bring" value={scheme.documents} path={`${index}.documents`} multiline {...common} onChange={documents => update(index, { ...scheme, documents })} />
      <fieldset className="services-pick">
        <legend>Show as &ldquo;might apply&rdquo; when the patient&hellip; (any of these)</legend>
        {schemeQuestions.map(item => {
          const on = scheme.match.anyOf.some(rule => rule.question === item.question && rule.is === 'yes');
          return <label key={item.question}><input type="checkbox" checked={on} onChange={event => update(index, { ...scheme, match: { anyOf: event.target.checked
            ? [...scheme.match.anyOf, { question: item.question, is: 'yes' }] : scheme.match.anyOf.filter(rule => rule.question !== item.question) } })} /> {item.label}</label>;
        })}
        <Issues errors={issuesAt(common.errors, `${index}.match`)} warnings={issuesAt(common.warnings, `${index}.match`)} />
      </fieldset>
      <fieldset className="services-pick">
        <legend>Covers</legend>
        {(['opd', 'admission'] as const).map(type => <label key={type}><input type="checkbox" checked={scheme.appliesTo.includes(type)}
          onChange={event => update(index, { ...scheme, appliesTo: event.target.checked ? [...scheme.appliesTo, type] : scheme.appliesTo.filter(item => item !== type) })} /> {type === 'opd' ? 'OPD visits' : 'Admissions'}</label>)}
        <span className="hint">None ticked = both.</span>
      </fieldset>
      <label className="field-label">States where it runs (none selected = all states)
        <select multiple size={6} value={scheme.states} onChange={event => update(index, { ...scheme, states: [...event.target.selectedOptions].map(option => option.value) })}>
          {indianStates.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select>
      </label>
      <div className="number-row">
        <label className="number-field">Official source title <input type="text" value={scheme.source.title} onChange={event => update(index, { ...scheme, source: { ...scheme.source, title: event.target.value } })} /></label>
        <label className="number-field">Official source link (https) <input type="url" value={scheme.source.url} onChange={event => update(index, { ...scheme, source: { ...scheme.source, url: event.target.value } })} /></label>
        <label className="number-field">Last checked on <input type="date" value={scheme.lastCheckedOn} onChange={event => update(index, { ...scheme, lastCheckedOn: event.target.value })} /></label>
      </div>
      <Issues errors={issuesAt(common.errors, `${index}.source`).concat(issuesAt(common.errors, `${index}.lastCheckedOn`))} warnings={issuesAt(common.warnings, `${index}.lastCheckedOn`)} />
    </section>)}
    <button type="button" className="secondary-button" onClick={() => onChange([...data, blank()])}>Add a scheme</button>
  </div>;
}
