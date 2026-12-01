import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { AccountRole, SessionUser } from './auth-store';
import { defaultDatabasePath } from './auth-store';
import { openNullable, openText, sealNullable, sealText } from './data-crypto';

export type TaskStatus = 'sent' | 'acknowledged' | 'completed' | 'cancelled';
export type TaskPriority = 'normal' | 'urgent';
export type TaskSource = 'manual' | 'workflow';
type StaffRole = 'doctor' | 'nurse' | 'desk' | 'admin';

export interface StaffTask {
  id: string;
  actionId: string;
  encounterId: string;
  sender: { id: string; name: string; role: StaffRole };
  recipient: { id: string; name: string; role: StaffRole };
  title: string;
  message: string;
  transcript: string;
  source: TaskSource;
  priority: TaskPriority;
  status: TaskStatus;
  createdAt: string;
  acknowledgedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  /** A reminder's time (a task to oneself set by voice), or null. Pakka speaks the task when it falls due. */
  dueAt: string | null;
}

export interface TaskEvent {
  id: number;
  type: 'created' | 'acknowledged' | 'completed' | 'cancelled' | 'reassigned';
  actor: { id: string; name: string; role: AccountRole };
  at: string;
  note: string | null;
}

export class TaskError extends Error {
  constructor(public readonly status: number, message: string, public readonly reason = 'task') {
    super(message);
    this.name = 'TaskError';
  }
}

type TaskRow = {
  id: string; action_id: string; encounter_id: string;
  sender_id: string; sender_name: string; sender_role: StaffRole;
  recipient_id: string; recipient_name: string; recipient_role: StaffRole;
  title: string; message: string; transcript: string; source: TaskSource; priority: TaskPriority; status: TaskStatus;
  created_at: string; acknowledged_at: string | null; completed_at: string | null;
  cancelled_at: string | null; cancel_reason: string | null; due_at: string | null;
};

const allowedRoles: readonly string[] = ['doctor', 'nurse', 'desk', 'admin'];
const validText = (value: unknown, label: string, max: number): string => {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new TaskError(422, `${label} is required and must be at most ${max} characters.`, 'validation');
  return value.trim();
};

export class TaskStore {
  private readonly db: DatabaseSync;

  constructor(path = defaultDatabasePath()) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS staff_tasks (
        id TEXT PRIMARY KEY,
        action_id TEXT UNIQUE NOT NULL,
        encounter_id TEXT NOT NULL,
        sender_id TEXT NOT NULL,
        sender_name TEXT NOT NULL,
        sender_role TEXT NOT NULL,
        recipient_id TEXT NOT NULL,
        recipient_name TEXT NOT NULL,
        recipient_role TEXT NOT NULL,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        transcript TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'workflow')),
        priority TEXT NOT NULL CHECK (priority IN ('normal', 'urgent')),
        status TEXT NOT NULL CHECK (status IN ('sent', 'acknowledged', 'completed', 'cancelled')),
        created_at TEXT NOT NULL,
        acknowledged_at TEXT,
        completed_at TEXT,
        cancelled_at TEXT,
        cancel_reason TEXT
      );
      CREATE INDEX IF NOT EXISTS staff_tasks_recipient_status ON staff_tasks (recipient_id, status, created_at);
      CREATE INDEX IF NOT EXISTS staff_tasks_sender_status ON staff_tasks (sender_id, status, created_at);
      CREATE INDEX IF NOT EXISTS staff_tasks_encounter ON staff_tasks (encounter_id, created_at);
      CREATE TABLE IF NOT EXISTS staff_task_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        task_id TEXT NOT NULL,
        type TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        actor_name TEXT NOT NULL,
        actor_role TEXT NOT NULL,
        at TEXT NOT NULL,
        note TEXT
      );
      CREATE INDEX IF NOT EXISTS staff_task_events_task ON staff_task_events (task_id, id);
    `);
    try { this.db.exec("ALTER TABLE staff_tasks ADD COLUMN source TEXT NOT NULL DEFAULT 'manual'"); } catch { /* already migrated */ }
    try { this.db.exec('ALTER TABLE staff_tasks ADD COLUMN due_at TEXT'); } catch { /* already migrated */ }
  }

  close(): void { this.db.close(); }

  private row(id: string): TaskRow | undefined {
    return this.db.prepare('SELECT * FROM staff_tasks WHERE id = ?').get(id) as TaskRow | undefined;
  }

  private toTask(row: TaskRow): StaffTask {
    return {
      id: row.id, actionId: row.action_id, encounterId: row.encounter_id,
      sender: { id: row.sender_id, name: openText(row.sender_name, 'task_staff_name'), role: row.sender_role },
      recipient: { id: row.recipient_id, name: openText(row.recipient_name, 'task_staff_name'), role: row.recipient_role },
      title: openText(row.title, 'task_title'), message: openText(row.message, 'task_message'), transcript: openText(row.transcript, 'task_transcript'), source: row.source,
      priority: row.priority, status: row.status, createdAt: row.created_at, acknowledgedAt: row.acknowledged_at,
      completedAt: row.completed_at, cancelledAt: row.cancelled_at, cancelReason: openNullable(row.cancel_reason, 'task_cancel_reason'),
      dueAt: row.due_at ?? null,
    };
  }

  private event(taskId: string, type: TaskEvent['type'], actor: SessionUser, note: string | null): void {
    this.db.prepare(`INSERT INTO staff_task_events (task_id, type, actor_id, actor_name, actor_role, at, note) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run(taskId, type, actor.id, sealText(actor.name, 'task_staff_name'), actor.role, new Date().toISOString(), note ? sealText(note, 'task_event_note') : null);
  }

  create(input: { actionId: string; encounterId: string; sender: SessionUser; recipient: { id: string; name: string; role: StaffRole };
    title: string; message: string; transcript: string; priority?: TaskPriority; source?: TaskSource; dueAt?: string | null }): StaffTask {
    if (!allowedRoles.includes(input.sender.role) || !allowedRoles.includes(input.recipient.role)) throw new TaskError(403, 'Tasks can only be sent between staff accounts.', 'role');
    const actionId = validText(input.actionId, 'actionId', 100);
    const encounterId = validText(input.encounterId, 'encounterId', 100);
    const title = validText(input.title, 'title', 160);
    const message = validText(input.message, 'message', 2000);
    const transcript = validText(input.transcript, 'transcript', 5000);
    const priority = input.priority ?? 'normal';
    if (priority !== 'normal' && priority !== 'urgent') throw new TaskError(422, 'Unknown task priority.', 'validation');
    const dueAt = input.dueAt ?? null;
    if (dueAt !== null && (Number.isNaN(Date.parse(dueAt)) || input.recipient.id !== input.sender.id)) throw new TaskError(422, 'A due time is only for a reminder to yourself.', 'validation');
    const existing = this.db.prepare('SELECT * FROM staff_tasks WHERE action_id = ?').get(actionId) as TaskRow | undefined;
    if (existing) return this.toTask(existing);
    const id = `task_${randomUUID()}`;
    const createdAt = new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare(`INSERT INTO staff_tasks
        (id, action_id, encounter_id, sender_id, sender_name, sender_role, recipient_id, recipient_name, recipient_role, title, message, transcript, source, priority, status, created_at, due_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'sent', ?, ?)`)
        .run(id, actionId, encounterId, input.sender.id, sealText(input.sender.name, 'task_staff_name'), input.sender.role,
          input.recipient.id, sealText(input.recipient.name, 'task_staff_name'), input.recipient.role,
          sealText(title, 'task_title'), sealText(message, 'task_message'), sealText(transcript, 'task_transcript'), input.source ?? 'manual', priority, createdAt, dueAt);
      this.event(id, 'created', input.sender, `recipient:${input.recipient.id};priority:${priority}`);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    return this.toTask(this.row(id)!);
  }

  list(user: SessionUser, view: 'inbox' | 'sent' | 'all' = 'inbox'): StaffTask[] {
    let rows: TaskRow[];
    if (view === 'sent') rows = this.db.prepare('SELECT * FROM staff_tasks WHERE sender_id = ? ORDER BY created_at DESC LIMIT 100').all(user.id) as TaskRow[];
    else if (view === 'all' && user.role === 'admin') rows = this.db.prepare('SELECT * FROM staff_tasks ORDER BY created_at DESC LIMIT 200').all() as TaskRow[];
    else rows = this.db.prepare('SELECT * FROM staff_tasks WHERE recipient_id = ? ORDER BY CASE status WHEN \'sent\' THEN 0 WHEN \'acknowledged\' THEN 1 ELSE 2 END, created_at DESC LIMIT 100').all(user.id) as TaskRow[];
    return rows.map(row => this.toTask(row));
  }

  /** Every task about one visit (for its history), newest first. Staff only; callers check the role. */
  forEncounter(encounterId: string, limit = 50): StaffTask[] {
    return (this.db.prepare('SELECT * FROM staff_tasks WHERE encounter_id = ? ORDER BY created_at DESC LIMIT ?').all(encounterId, limit) as TaskRow[]).map(row => this.toTask(row));
  }

  get(id: string, user: SessionUser): StaffTask | null {
    const row = this.row(id);
    if (!row) return null;
    if (user.role !== 'admin' && row.sender_id !== user.id && row.recipient_id !== user.id) throw new TaskError(403, 'You cannot open this task.', 'ownership');
    return this.toTask(row);
  }

  events(id: string, user: SessionUser): TaskEvent[] {
    const task = this.get(id, user);
    if (!task) return [];
    const rows = this.db.prepare('SELECT * FROM staff_task_events WHERE task_id = ? ORDER BY id').all(id) as { id: number; type: TaskEvent['type']; actor_id: string; actor_name: string; actor_role: AccountRole; at: string; note: string | null }[];
    return rows.map(row => ({ id: row.id, type: row.type, actor: { id: row.actor_id, name: openText(row.actor_name, 'task_staff_name'), role: row.actor_role }, at: row.at, note: openNullable(row.note, 'task_event_note') }));
  }

  /** Open (sent or acknowledged) automatic tasks whose action ID starts with the prefix, e.g. `workflow:SYN-IPD-001:`. */
  openWorkflowTasks(actionPrefix: string): StaffTask[] {
    const rows = this.db.prepare(`SELECT * FROM staff_tasks WHERE source = 'workflow' AND status IN ('sent', 'acknowledged')
      AND substr(action_id, 1, ?) = ? ORDER BY created_at`).all(actionPrefix.length, actionPrefix) as TaskRow[];
    return rows.map(row => this.toTask(row));
  }

  /**
   * Closes an open automatic task whose step the case has already moved past. Only workflow tasks can be closed this
   * way; the note and the acting user (whose change moved the case on) are kept in the task's event history.
   */
  closeSupersededWorkflowTask(id: string, actor: SessionUser, note: string): void {
    const row = this.row(id);
    if (!row || row.source !== 'workflow' || !['sent', 'acknowledged'].includes(row.status)) return;
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare(`UPDATE staff_tasks SET status = 'completed', completed_at = ? WHERE id = ?`).run(new Date().toISOString(), id);
      this.event(id, 'completed', actor, note);
      this.db.exec('COMMIT');
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }

  /**
   * Moves the case's open automatic tasks for one role to a newly assigned person. The task goes back to "sent" so the
   * new person acknowledges it themselves; the move is kept in the task's history. Manual tasks are never moved.
   */
  reassignOpenWorkflowTasks(actionPrefix: string, role: StaffRole, recipient: { id: string; name: string }, actor: SessionUser, note: string): number {
    const moving = this.openWorkflowTasks(actionPrefix).filter(task => task.recipient.role === role && task.recipient.id !== recipient.id);
    if (!moving.length) return 0;
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const task of moving) {
        this.db.prepare(`UPDATE staff_tasks SET recipient_id = ?, recipient_name = ?, status = 'sent', acknowledged_at = NULL WHERE id = ?`)
          .run(recipient.id, sealText(recipient.name, 'task_staff_name'), task.id);
        this.event(task.id, 'reassigned', actor, `${note} (from ${task.recipient.id} to ${recipient.id})`);
      }
      this.db.exec('COMMIT');
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
    return moving.length;
  }

  updateStatus(id: string, status: Exclude<TaskStatus, 'sent'>, actor: SessionUser, reason?: string): StaffTask {
    const row = this.row(id);
    if (!row) throw new TaskError(404, 'Task not found.', 'not_found');
    const isRecipient = row.recipient_id === actor.id;
    const isSender = row.sender_id === actor.id;
    if (actor.role !== 'admin' && !isRecipient && !(status === 'cancelled' && isSender)) throw new TaskError(403, 'You cannot change this task.', 'ownership');
    if (status === 'acknowledged' && (!isRecipient || row.status !== 'sent')) throw new TaskError(409, 'Only the recipient can acknowledge a sent task.', 'transition');
    if (status === 'completed' && (!isRecipient || !['sent', 'acknowledged'].includes(row.status))) throw new TaskError(409, 'Only an open task can be completed by its recipient.', 'transition');
    if (status === 'cancelled' && !['sent', 'acknowledged'].includes(row.status)) throw new TaskError(409, 'Only an open task can be cancelled.', 'transition');
    if (status === 'cancelled' && reason && reason.length > 300) throw new TaskError(422, 'The cancellation reason is too long.', 'validation');
    const at = new Date().toISOString();
    const column = status === 'acknowledged' ? 'acknowledged_at' : status === 'completed' ? 'completed_at' : 'cancelled_at';
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare(`UPDATE staff_tasks SET status = ?, ${column} = ?, cancel_reason = ? WHERE id = ?`).run(status, at, status === 'cancelled' ? (reason ? sealText(reason, 'task_cancel_reason') : null) : row.cancel_reason, id);
      this.event(id, status, actor, reason ?? null);
      this.db.exec('COMMIT');
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
    return this.toTask(this.row(id)!);
  }
}

const globalTasks = globalThis as typeof globalThis & { pakkaTaskStore?: TaskStore };
export function taskStore(): TaskStore {
  if (!globalTasks.pakkaTaskStore) globalTasks.pakkaTaskStore = new TaskStore();
  return globalTasks.pakkaTaskStore;
}
