import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { AccountRole, SessionUser } from './auth-store';
import { defaultDatabasePath } from './auth-store';
import { openText, sealText } from './data-crypto';

/** The roles a case can have one named person for. Assignment decides whose inbox a handoff goes to, nothing more. */
export type CareTeamRole = 'doctor' | 'desk';
export const careTeamRoles: readonly CareTeamRole[] = ['doctor', 'desk'];

export interface Assignee { id: string; name: string }
export interface AssignmentEntry {
  role: CareTeamRole;
  assignee: Assignee | null;
  by: { id: string; name: string; role: AccountRole };
  at: string;
}
export type CareTeam = Record<CareTeamRole, Assignee | null>;

type Row = { id: number; encounter_id: string; role: CareTeamRole; user_id: string | null; user_name: string | null;
  by_id: string; by_name: string; by_role: AccountRole; at: string };

/**
 * Append-only: every assignment, reassignment or removal is a new row, so the history stays visible. The current
 * team is the latest row per role. Names are sealed with the field-level key; erasing the visit removes the rows.
 */
export class CareTeamStore {
  private readonly db: DatabaseSync;

  constructor(path = defaultDatabasePath()) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS case_assignments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        encounter_id TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('doctor', 'desk')),
        user_id TEXT,
        user_name TEXT,
        by_id TEXT NOT NULL,
        by_name TEXT NOT NULL,
        by_role TEXT NOT NULL,
        at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS case_assignments_encounter ON case_assignments (encounter_id, role, id);
    `);
  }

  close(): void { this.db.close(); }

  private entry(row: Row): AssignmentEntry {
    return {
      role: row.role,
      assignee: row.user_id ? { id: row.user_id, name: openText(row.user_name ?? '', 'care_team_name') } : null,
      by: { id: row.by_id, name: openText(row.by_name, 'care_team_name'), role: row.by_role },
      at: row.at,
    };
  }

  current(encounterId: string): CareTeam {
    const team: CareTeam = { doctor: null, desk: null };
    for (const role of careTeamRoles) {
      const row = this.db.prepare('SELECT * FROM case_assignments WHERE encounter_id = ? AND role = ? ORDER BY id DESC LIMIT 1').get(encounterId, role) as Row | undefined;
      team[role] = row ? this.entry(row).assignee : null;
    }
    return team;
  }

  history(encounterId: string): AssignmentEntry[] {
    return (this.db.prepare('SELECT * FROM case_assignments WHERE encounter_id = ? ORDER BY id DESC LIMIT 50').all(encounterId) as Row[]).map(row => this.entry(row));
  }

  /** Records a new assignment (or a removal, with `assignee` null). Returns false when nothing would change. */
  assign(encounterId: string, role: CareTeamRole, assignee: Assignee | null, by: SessionUser): boolean {
    if ((this.current(encounterId)[role]?.id ?? null) === (assignee?.id ?? null)) return false;
    this.db.prepare(`INSERT INTO case_assignments (encounter_id, role, user_id, user_name, by_id, by_name, by_role, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(encounterId, role, assignee?.id ?? null, assignee ? sealText(assignee.name, 'care_team_name') : null,
        by.id, sealText(by.name, 'care_team_name'), by.role, new Date().toISOString());
    return true;
  }
}

const globalCareTeam = globalThis as typeof globalThis & { pakkaCareTeamStore?: CareTeamStore };
export function careTeamStore(): CareTeamStore {
  if (!globalCareTeam.pakkaCareTeamStore) globalCareTeam.pakkaCareTeamStore = new CareTeamStore();
  return globalCareTeam.pakkaCareTeamStore;
}

/**
 * Who may change which slot. The treating doctor is set by the nurse, desk or an admin (a doctor may take a case
 * themselves). The Ayushman Mitra claims a case for themselves; only an admin assigns someone else.
 */
export function assignmentAllowed(actor: SessionUser, role: CareTeamRole, assigneeId: string | null, currentId: string | null): boolean {
  if (actor.role === 'admin') return true;
  if (role === 'doctor') return actor.role === 'nurse' || actor.role === 'desk' || (actor.role === 'doctor' && assigneeId === actor.id);
  // A Mitra takes a case for themselves, or releases it only when it is theirs.
  return actor.role === 'desk' && (assigneeId === actor.id || (assigneeId === null && currentId === actor.id));
}
