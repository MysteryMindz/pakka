// Versioned hospital content (B13, docs/api-contract-content.md). Each kind has at most one draft, edited in
// place, and one published version; publishing archives the previous one. Patients only ever see published
// content; until the hospital publishes its own, the shipped fictional seed (version 0) is used.
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import seed from '../../seed/content/demo.json';
import {
  checkShape, contentKinds, missingRooms, resetChangedReviews, validate,
  type ContentData, type ContentKind, type Validation,
} from '../domain/content';
import { defaultDatabasePath } from './auth-store';

export interface Person { id: string; name: string; }
export interface PublishedVersion<K extends ContentKind = ContentKind> {
  version: number; fictional: boolean; data: ContentData[K]; publishedAt: string; publishedBy: Person;
  /** The approver; always the same person as publishedBy (publishing is the approval). */
  approvedBy: Person; note: string | null;
}
export interface DraftVersion<K extends ContentKind = ContentKind> {
  version: number; data: ContentData[K]; createdBy: Person; createdAt: string; updatedBy: Person; updatedAt: string; validation: Validation;
}
export interface HistoryEntry { version: number; fictional: boolean; publishedAt: string; publishedBy: Person; approvedBy: Person; note: string | null; }

/** A refusal with the contract's reason code. */
export class ContentRefusal extends Error {
  constructor(readonly status: number, readonly reason: string, message: string, readonly details: Record<string, unknown> = {}) {
    super(message);
    this.name = 'ContentRefusal';
  }
}

const SEED_PERSON: Person = { id: 'seed', name: 'Shipped demo content' };
const SEED_TIME = '2026-11-29T00:00:00.000Z';
const seedData = seed as unknown as ContentData & { fictional: true };

type Row = { kind: ContentKind; version: number; status: 'draft' | 'published' | 'archived'; data: string;
  created_by: string; created_by_name: string; created_at: string; updated_by: string; updated_by_name: string; updated_at: string;
  published_by: string | null; published_by_name: string | null; published_at: string | null; note: string | null };

const SEED_ENTRY: HistoryEntry = { version: 0, fictional: true, publishedAt: SEED_TIME, publishedBy: SEED_PERSON, approvedBy: SEED_PERSON, note: 'Fictional demo content' };

function historyEntry(row: Row): HistoryEntry {
  const publisher = { id: row.published_by!, name: row.published_by_name! };
  return { version: row.version, fictional: false, publishedAt: row.published_at!, publishedBy: publisher, approvedBy: publisher, note: row.note };
}

const emptyData:{ [K in ContentKind]: ContentData[K] } = {
  hospital: { name: { en: null }, address: { en: null }, helpDesk: { en: null }, emergencyEntrance: { en: null }, openingHours: { en: null } },
  rooms: [], departments: [], answers: [], schemes: [],
};

export class ContentStore {
  private readonly db: DatabaseSync;

  constructor(path = defaultDatabasePath()) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS content_versions (
        kind TEXT NOT NULL CHECK (kind IN ('hospital', 'departments', 'rooms', 'answers', 'schemes')),
        version INTEGER NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'archived')),
        data TEXT NOT NULL,
        created_by TEXT NOT NULL, created_by_name TEXT NOT NULL, created_at TEXT NOT NULL,
        updated_by TEXT NOT NULL, updated_by_name TEXT NOT NULL, updated_at TEXT NOT NULL,
        published_by TEXT, published_by_name TEXT, published_at TEXT, note TEXT,
        PRIMARY KEY (kind, version)
      );
    `);
    this.allowSchemesKind();
  }

  /** Databases made before scheme help (B8) only allow four kinds; rebuild the table with the same rows. */
  private allowSchemesKind(): void {
    const row = this.db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'content_versions'").get() as { sql: string } | undefined;
    if (!row || row.sql.includes("'schemes'")) return;
    this.db.exec(`BEGIN IMMEDIATE;
      ALTER TABLE content_versions RENAME TO content_versions_old;
      CREATE TABLE content_versions (
        kind TEXT NOT NULL CHECK (kind IN ('hospital', 'departments', 'rooms', 'answers', 'schemes')),
        version INTEGER NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'archived')),
        data TEXT NOT NULL,
        created_by TEXT NOT NULL, created_by_name TEXT NOT NULL, created_at TEXT NOT NULL,
        updated_by TEXT NOT NULL, updated_by_name TEXT NOT NULL, updated_at TEXT NOT NULL,
        published_by TEXT, published_by_name TEXT, published_at TEXT, note TEXT,
        PRIMARY KEY (kind, version)
      );
      INSERT INTO content_versions SELECT * FROM content_versions_old;
      DROP TABLE content_versions_old;
      COMMIT;`);
  }

  close(): void { this.db.close(); }

  private latest(kind: ContentKind, status: 'draft' | 'published'): Row | undefined {
    return this.db.prepare('SELECT * FROM content_versions WHERE kind = ? AND status = ? ORDER BY version DESC LIMIT 1').get(kind, status) as Row | undefined;
  }

  /** What patients and the queue see: the published version, or the fictional seed. */
  published<K extends ContentKind>(kind: K): PublishedVersion<K> {
    const row = this.latest(kind, 'published');
    if (!row) return { version: 0, fictional: true, data: structuredClone(seedData[kind]) as ContentData[K], publishedAt: SEED_TIME,
      publishedBy: SEED_PERSON, approvedBy: SEED_PERSON, note: 'Fictional demo content' };
    const publisher = { id: row.published_by!, name: row.published_by_name! };
    return { version: row.version, fictional: false, data: JSON.parse(row.data) as ContentData[K], publishedAt: row.published_at!,
      publishedBy: publisher, approvedBy: publisher, note: row.note };
  }

  draft<K extends ContentKind>(kind: K): DraftVersion<K> | null {
    const row = this.latest(kind, 'draft');
    if (!row) return null;
    const data = JSON.parse(row.data) as ContentData[K];
    return { version: row.version, data, createdBy: { id: row.created_by, name: row.created_by_name }, createdAt: row.created_at,
      updatedBy: { id: row.updated_by, name: row.updated_by_name }, updatedAt: row.updated_at, validation: this.validation(kind, data) };
  }

  /** Field errors and warnings, plus rooms this draft refers to that are not published yet. */
  validation(kind: ContentKind, data: unknown): Validation {
    const result = validate(kind, data);
    for (const id of missingRooms(kind, data, this.published('rooms').data.map(room => room.id))) {
      result.warnings.push({ path: '', message: `Room "${id}" is not in the published rooms yet; publish rooms first.` });
    }
    return result;
  }

  history(kind: ContentKind): HistoryEntry[] {
    const rows = this.db.prepare("SELECT * FROM content_versions WHERE kind = ? AND status = 'archived' ORDER BY version DESC").all(kind) as Row[];
    const entries = rows.map(row => historyEntry(row));
    if (this.latest(kind, 'published')) entries.push(SEED_ENTRY);
    return entries;
  }

  version<K extends ContentKind>(kind: K, version: number): (HistoryEntry & { status: 'published' | 'archived'; data: ContentData[K] }) | null {
    if (version === 0) {
      return { ...SEED_ENTRY, status: this.latest(kind, 'published') ? 'archived' : 'published', data: structuredClone(seedData[kind]) as ContentData[K] };
    }
    const row = this.db.prepare("SELECT * FROM content_versions WHERE kind = ? AND version = ? AND status != 'draft'").get(kind, version) as Row | undefined;
    if (!row) return null;
    return { ...historyEntry(row), status: row.status as 'published' | 'archived', data: JSON.parse(row.data) as ContentData[K] };
  }

  /** Kinds whose live version was published by the person who wrote or last edited it (real mode refuses these). */
  selfApprovedKinds(): ContentKind[] {
    return contentKinds.filter(kind => {
      const row = this.latest(kind, 'published');
      return row && (row.published_by === row.created_by || row.published_by === row.updated_by);
    });
  }

  /** C4: a new draft, copied from the published version or empty. */
  createDraft<K extends ContentKind>(kind: K, from: 'published' | 'empty', editor: Person, now = new Date()): DraftVersion<K> {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      if (this.latest(kind, 'draft')) throw new ContentRefusal(409, 'draft_exists', 'A draft already exists for this content.');
      const data = from === 'published' ? this.published(kind).data : structuredClone(emptyData[kind]);
      const next = (this.db.prepare('SELECT COALESCE(MAX(version), 0) + 1 AS v FROM content_versions WHERE kind = ?').get(kind) as { v: number }).v;
      const stamp = now.toISOString();
      this.db.prepare(`INSERT INTO content_versions (kind, version, status, data, created_by, created_by_name, created_at, updated_by, updated_by_name, updated_at)
        VALUES (?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?)`).run(kind, next, JSON.stringify(data), editor.id, editor.name, stamp, editor.id, editor.name, stamp);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    return this.draft(kind)!;
  }

  /**
   * C4: saves the draft even if it is not valid yet (only publish needs it valid). Malformed shapes are refused.
   * Any text whose words changed loses its review status.
   */
  saveDraft<K extends ContentKind>(kind: K, data: unknown, editor: Person, expectedUpdatedAt: string, now = new Date()): DraftVersion<K> {
    checkShape(kind, data);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const row = this.latest(kind, 'draft');
      if (!row) throw new ContentRefusal(409, 'draft_changed', 'This draft was published or discarded since you opened it; reload first.');
      if (row.updated_at !== expectedUpdatedAt) throw new ContentRefusal(409, 'draft_changed', 'Another admin saved this draft first; review their version.', { draft: this.draft(kind) });
      const stored = resetChangedReviews(kind, data, JSON.parse(row.data));
      const stamp = now.toISOString() === row.updated_at ? new Date(now.getTime() + 1).toISOString() : now.toISOString();
      this.db.prepare("UPDATE content_versions SET data = ?, updated_by = ?, updated_by_name = ?, updated_at = ? WHERE kind = ? AND version = ?")
        .run(JSON.stringify(stored), editor.id, editor.name, stamp, kind, row.version);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    return this.draft(kind)!;
  }

  discardDraft(kind: ContentKind): boolean {
    return Number(this.db.prepare("DELETE FROM content_versions WHERE kind = ? AND status = 'draft'").run(kind).changes) > 0;
  }

  /**
   * C5: makes the draft live. Refuses while it has errors, while it points at unpublished rooms, when new rooms
   * would strand published departments or answers, and (real mode) when the approver also wrote it.
   */
  publish<K extends ContentKind>(kind: K, approver: Person, expectedUpdatedAt: string, note: string | null, requireSecondPerson: boolean, now = new Date()): PublishedVersion<K> {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const row = this.latest(kind, 'draft');
      if (!row) throw new ContentRefusal(409, 'draft_changed', 'There is no draft to publish.');
      if (row.updated_at !== expectedUpdatedAt) throw new ContentRefusal(409, 'draft_changed', 'This draft changed since you reviewed it; review it again before publishing.');
      if (requireSecondPerson && (row.created_by === approver.id || row.updated_by === approver.id)) {
        throw new ContentRefusal(403, 'second_admin_required', 'A second admin must approve: whoever wrote or last edited a draft cannot publish it.');
      }
      const data = JSON.parse(row.data) as unknown;
      const validation = validate(kind, data);
      if (validation.errors.length) throw new ContentRefusal(422, 'invalid', 'Fix the errors before publishing.', { validation });
      const missing = missingRooms(kind, data, this.published('rooms').data.map(room => room.id)).map(id => ({ kind: 'rooms', id }));
      if (kind === 'rooms') {
        const ids = (data as { id: string }[]).map(room => room.id);
        for (const other of ['departments', 'answers'] as const) {
          for (const id of missingRooms(other, this.published(other).data, ids)) missing.push({ kind: 'rooms', id });
        }
      }
      if (missing.length) {
        throw new ContentRefusal(422, 'missing_reference', kind === 'rooms'
          ? 'Published departments or answers still use a room this draft removes; update them first.'
          : 'This draft uses rooms that are not published; publish rooms first.', { missing });
      }
      const stamp = now.toISOString();
      this.db.prepare("UPDATE content_versions SET status = 'archived' WHERE kind = ? AND status = 'published'").run(kind);
      this.db.prepare(`UPDATE content_versions SET status = 'published', published_by = ?, published_by_name = ?, published_at = ?, note = ?
        WHERE kind = ? AND version = ?`).run(approver.id, approver.name, stamp, note, kind, row.version);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    return this.published(kind);
  }

  /** True once every kind has the hospital's own published content (no fictional seed left). */
  hospitalContentComplete(): boolean {
    return contentKinds.every(kind => Boolean(this.latest(kind, 'published')));
  }
}
