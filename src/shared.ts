import { z } from 'zod';

export const days = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta'] as const;
export const catalog = {
  rooms: [
    { id: 'room-a', name: 'Lab 01', detail: 'Laboratório · 30 lugares' },
    { id: 'room-b', name: 'Lab 02', detail: 'Laboratório · 30 lugares' },
    { id: 'room-c', name: 'Sala 12', detail: 'Teórica · 40 lugares' },
    { id: 'room-d', name: 'Sala 15', detail: 'Teórica · 40 lugares' },
  ],
  teachers: [
    { id: 'teacher-a', name: 'Docente Aurora' },
    { id: 'teacher-b', name: 'Docente Bento' },
    { id: 'teacher-c', name: 'Docente Clara' },
    { id: 'teacher-d', name: 'Docente Davi' },
  ],
  groups: [
    { id: 'group-a', name: 'Turma A', color: 'mint' },
    { id: 'group-b', name: 'Turma B', color: 'lavender' },
    { id: 'group-c', name: 'Turma C', color: 'blue' },
    { id: 'group-d', name: 'Turma D', color: 'sand' },
  ],
} as const;

const id = z.string().min(1).max(100);
const time = z.number().int().min(8 * 60).max(18 * 60);
const slot = z.object({ day: z.number().int().min(0).max(4), start: time, end: time, roomId: id });
export const lessonInputSchema = slot.extend({ title: z.string().trim().min(1).max(80), teacherId: id, groupId: id });
export const operationSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('create'), lesson: lessonInputSchema }),
  z.object({ kind: z.literal('move'), lessonId: id, slot }),
]);
export const stageSchema = z.object({ sessionId: id, requestId: id, operation: operationSchema });
export const decisionSchema = z.object({ revision: z.number().int().nonnegative(), selected: z.array(id).min(1).max(10) });

export type LessonInput = z.infer<typeof lessonInputSchema>;
export type Lesson = LessonInput & { id: string };
export type Operation = z.infer<typeof operationSchema>;
export type ProposalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type Proposal = {
  id: string; sessionId: string; requestId: string; operation: Operation;
  before: Lesson | null; after: Lesson; status: ProposalStatus;
};
export type SessionState = 'OPEN' | 'READY' | 'MERGED' | 'DISCARDED';
export type Session = {
  id: string; title: string; baseVersion: number; revision: number; state: SessionState;
  createdAt: string; selected: string[];
};
export type Conflict = { kind: 'room' | 'teacher' | 'group'; lessonId: string; title: string; message: string };
export type ReviewedProposal = Proposal & { conflicts: Conflict[] };
export type Review = Session & { stale: boolean; proposals: ReviewedProposal[] };
export type AuditEntry = { id: string; action: 'session.opened' | 'proposal.staged' | 'session.ready' | 'session.merged' | 'session.discarded'; at: string; text: string; sessionId: string; actor: 'MCP' | 'Sistema' | 'Revisor' };
export type Workspace = { version: number; lessons: Lesson[]; sessions: Review[]; audit: AuditEntry[]; reviewer: boolean };

export const formatTime = (minute: number): string => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
export const roomName = (id: string): string => catalog.rooms.find(room => room.id === id)?.name ?? id;
export const teacherName = (id: string): string => catalog.teachers.find(teacher => teacher.id === id)?.name ?? id;
export const groupName = (id: string): string => catalog.groups.find(group => group.id === id)?.name ?? id;
