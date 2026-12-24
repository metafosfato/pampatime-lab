import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { catalog, formatTime, type AuditEntry, type Conflict, type Lesson, type Operation, type Proposal, type Review, type Session, type Workspace } from '../shared.js';
import { seedLessons } from './seed.js';

export class DomainError extends Error {
  constructor(public readonly code: string, message: string, public readonly status = 409, public readonly details?: unknown) { super(message); }
}

export function findConflicts(candidate: Lesson, lessons: Lesson[]): Conflict[] {
  return lessons.flatMap(other => {
    if (candidate.id === other.id || candidate.day !== other.day || candidate.start >= other.end || other.start >= candidate.end) return [];
    const overlaps: Conflict[] = [];
    const interval = `${formatTime(other.start)}–${formatTime(other.end)}`;
    if (other.roomId === candidate.roomId) overlaps.push({ kind: 'room', lessonId: other.id, title: other.title, message: `Sala ocupada por ${other.title}, ${interval}.` });
    if (other.teacherId === candidate.teacherId) overlaps.push({ kind: 'teacher', lessonId: other.id, title: other.title, message: `Docente já alocado em ${other.title}, ${interval}.` });
    if (other.groupId === candidate.groupId) overlaps.push({ kind: 'group', lessonId: other.id, title: other.title, message: `Turma já possui ${other.title}, ${interval}.` });
    return overlaps;
  });
}

function validateLesson(lesson: Lesson) {
  if (lesson.start >= lesson.end) throw new DomainError('INVALID_INTERVAL', 'O horário final deve ser posterior ao inicial.', 400);
  if (!catalog.rooms.some(room => room.id === lesson.roomId) || !catalog.teachers.some(teacher => teacher.id === lesson.teacherId) || !catalog.groups.some(group => group.id === lesson.groupId)) {
    throw new DomainError('INVALID_CATALOG', 'Selecione uma sala, um docente e uma turma do catálogo.', 400);
  }
}

const encode = (value: unknown) => JSON.stringify(value);
const decode = <T>(row: Record<string, unknown> | undefined): T | undefined => row ? JSON.parse(String(row.payload)) as T : undefined;
const isoNow = () => new Date().toISOString();

export class ScheduleStore {
  private readonly db: DatabaseSync;

  constructor(filename = ':memory:') {
    this.db = new DatabaseSync(filename);
    this.db.exec(`PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS lessons (id TEXT PRIMARY KEY, payload TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, payload TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS proposals (id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id), request_id TEXT NOT NULL, payload TEXT NOT NULL, UNIQUE(session_id, request_id));
      CREATE TABLE IF NOT EXISTS audit (id TEXT PRIMARY KEY, occurred_at TEXT NOT NULL, payload TEXT NOT NULL);`);
    this.transaction(() => {
      const initial = this.db.prepare('INSERT OR IGNORE INTO settings(key, value) VALUES (?, ?)').run('version', 1);
      if (initial.changes) for (const lesson of seedLessons) this.saveLesson(lesson);
    });
  }

  close() { this.db.close(); }

  private transaction<T>(operation: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = operation(); this.db.exec('COMMIT'); return result; }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }

  private rows<T>(sql: string, ...args: string[]): T[] {
    return this.db.prepare(sql).all(...args).map(row => decode<T>(row)!);
  }

  private version(): number { return Number(this.db.prepare("SELECT value FROM settings WHERE key = 'version'").get()?.value); }
  private lessons(): Lesson[] { return this.rows<Lesson>('SELECT payload FROM lessons').sort((a,b) => a.day - b.day || a.start - b.start || a.id.localeCompare(b.id)); }
  private session(id: string): Session {
    const value = decode<Session>(this.db.prepare('SELECT payload FROM sessions WHERE id=?').get(id));
    if (!value) throw new DomainError('SESSION_NOT_FOUND', 'Sessão não encontrada.', 404);
    return value;
  }
  private proposals(id: string): Proposal[] { return this.rows<Proposal>('SELECT payload FROM proposals WHERE session_id=? ORDER BY rowid', id); }
  private saveLesson(lesson: Lesson) { this.db.prepare('INSERT INTO lessons(id,payload) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').run(lesson.id, encode(lesson)); }
  private saveSession(session: Session) { this.db.prepare('INSERT INTO sessions(id,payload) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').run(session.id, encode(session)); }
  private saveProposal(proposal: Proposal) { this.db.prepare('INSERT INTO proposals(id,session_id,request_id,payload) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').run(proposal.id, proposal.sessionId, proposal.requestId, encode(proposal)); }

  private log(sessionId: string, action: AuditEntry['action'], actor: AuditEntry['actor'], text: string) {
    const entry: AuditEntry = { id: randomUUID(), sessionId, action, actor, text, at: isoNow() };
    this.db.prepare('INSERT INTO audit(id,occurred_at,payload) VALUES (?,?,?)').run(entry.id, entry.at, encode(entry));
  }

  private assertCurrent(session: Session) {
    if (session.baseVersion !== this.version()) throw new DomainError('STALE_SESSION', 'A grade oficial mudou. Descarte esta sessão e abra uma nova para revisar a base atual.');
  }

  workspace(reviewer = false): Workspace {
    const sessions = this.rows<Session>('SELECT payload FROM sessions ORDER BY rowid DESC LIMIT 30');
    return { version: this.version(), lessons: this.lessons(), sessions: sessions.map(session => this.review(session.id)), audit: this.rows<AuditEntry>('SELECT payload FROM audit ORDER BY rowid DESC LIMIT 30'), reviewer };
  }

  open(title: string): Review {
    return this.transaction(() => {
      const session: Session = { id: randomUUID(), title, baseVersion: this.version(), revision: 0, state: 'OPEN', createdAt: isoNow(), selected: [] };
      this.saveSession(session);
      this.log(session.id, 'session.opened', 'MCP', `Sessão aberta para a grade v${session.baseVersion}.`);
      return this.review(session.id);
    });
  }

  stage(id: string, requestId: string, operation: Operation): Review {
    return this.transaction(() => {
      const session = this.session(id);
      const existing = this.proposals(id).find(proposal => proposal.requestId === requestId);
      if (existing) {
        if (encode(existing.operation) !== encode(operation)) throw new DomainError('IDEMPOTENCY_CONFLICT', 'Esta chave de solicitação já foi utilizada com outra alteração.');
        return this.review(id);
      }
      if (session.state !== 'OPEN') throw new DomainError('SESSION_NOT_OPEN', 'A sessão não aceita novas propostas.');
      this.assertCurrent(session);
      if (this.proposals(id).length >= 10) throw new DomainError('SESSION_LIMIT', 'A sessão aceita até dez propostas.', 400);
      const official = this.lessons();
      const before = operation.kind === 'move' ? official.find(lesson => lesson.id === operation.lessonId) : null;
      if (operation.kind === 'move' && !before) throw new DomainError('LESSON_NOT_FOUND', 'A aula oficial não foi encontrada.', 404);
      if (before && this.proposals(id).some(proposal => proposal.after.id === before.id)) throw new DomainError('DUPLICATE_TARGET', 'Já existe uma proposta para esta aula na sessão.');
      const after = operation.kind === 'create' ? { id: randomUUID(), ...operation.lesson } : { ...before!, ...operation.slot };
      validateLesson(after);
      const proposal: Proposal = { id: randomUUID(), sessionId: id, requestId, operation, before: before ?? null, after, status: 'PENDING' };
      this.saveProposal(proposal);
      this.saveSession({ ...session, revision: session.revision + 1 });
      this.log(id, 'proposal.staged', 'MCP', `${after.title} · ${findConflicts(after, official).length ? 'conflito detectado' : 'aguarda revisão'}.`);
      return this.review(id);
    });
  }

  finish(id: string): Review {
    return this.transaction(() => {
      const session = this.session(id);
      if (session.state === 'READY') return this.review(id);
      if (session.state !== 'OPEN' || !this.proposals(id).length) throw new DomainError('SESSION_NOT_READY', 'Uma sessão aberta precisa de pelo menos uma proposta.');
      this.assertCurrent(session);
      this.saveSession({ ...session, state: 'READY' });
      this.log(id, 'session.ready', 'MCP', 'Sessão enviada para revisão humana.');
      return this.review(id);
    });
  }

  review(id: string): Review {
    const session = this.session(id);
    const official = this.lessons();
    const proposals = this.proposals(id).map(proposal => ({ ...proposal, conflicts: proposal.status === 'PENDING' ? findConflicts(proposal.after, official) : [] }));
    return { ...session, stale: ['OPEN', 'READY'].includes(session.state) && session.baseVersion !== this.version(), proposals };
  }

  merge(id: string, revision: number, selected: string[]): Review {
    return this.transaction(() => {
      const session = this.session(id);
      const sorted = [...selected].sort();
      if (session.state === 'MERGED' && session.revision === revision && encode(session.selected) === encode(sorted)) return this.review(id);
      if (session.state !== 'READY' || session.revision !== revision) throw new DomainError('SESSION_CHANGED', 'A revisão da sessão mudou ou não está pronta.');
      this.assertCurrent(session);
      const proposals = this.proposals(id);
      const accepted = proposals.filter(proposal => sorted.includes(proposal.id));
      if (!accepted.length || accepted.length !== sorted.length) throw new DomainError('INVALID_SELECTION', 'Selecione apenas propostas desta sessão, sem repetição.', 400);
      const acceptedTargets = new Set(accepted.map(proposal => proposal.after.id));
      const schedule = this.lessons().filter(lesson => !acceptedTargets.has(lesson.id));
      for (const proposal of accepted) {
        const conflicts = findConflicts(proposal.after, schedule);
        if (conflicts.length) throw new DomainError('SCHEDULE_CONFLICT', 'A seleção possui conflitos. Confira as propostas antes de aprovar.', 409, conflicts);
        schedule.push(proposal.after);
      }
      for (const proposal of proposals) {
        const approved = sorted.includes(proposal.id);
        if (approved) this.saveLesson(proposal.after);
        this.saveProposal({ ...proposal, status: approved ? 'APPROVED' : 'REJECTED' });
      }
      this.db.prepare("UPDATE settings SET value=value+1 WHERE key='version'").run();
      this.saveSession({ ...session, state: 'MERGED', selected: sorted });
      this.log(id, 'session.merged', 'Revisor', `${accepted.length} de ${proposals.length} propostas aplicadas à grade v${this.version()}.`);
      return this.review(id);
    });
  }

  discard(id: string, revision: number): Review {
    return this.transaction(() => {
      const session = this.session(id);
      if (session.state === 'DISCARDED' && session.revision === revision) return this.review(id);
      if (!['OPEN', 'READY'].includes(session.state) || session.revision !== revision) throw new DomainError('SESSION_CHANGED', 'A sessão não pode mais ser descartada.');
      for (const proposal of this.proposals(id)) this.saveProposal({ ...proposal, status: 'REJECTED' });
      this.saveSession({ ...session, state: 'DISCARDED' });
      this.log(id, 'session.discarded', 'Revisor', 'Sessão descartada sem alterar a grade oficial.');
      return this.review(id);
    });
  }

  reset() {
    this.transaction(() => {
      this.db.exec('DELETE FROM proposals; DELETE FROM sessions; DELETE FROM audit; DELETE FROM lessons;');
      for (const lesson of seedLessons) this.saveLesson(lesson);
      this.db.prepare("UPDATE settings SET value=1 WHERE key='version'").run();
    });
  }
}
