import type { Lesson, Operation } from '../shared.js';

export const seedLessons: Lesson[] = [
  { id: 'lesson-alg', title: 'Algoritmos', day: 0, start: 480, end: 570, roomId: 'room-a', teacherId: 'teacher-a', groupId: 'group-a' },
  { id: 'lesson-ux', title: 'Design de Interfaces', day: 0, start: 630, end: 720, roomId: 'room-c', teacherId: 'teacher-c', groupId: 'group-c' },
  { id: 'lesson-bd', title: 'Banco de Dados', day: 1, start: 600, end: 690, roomId: 'room-b', teacherId: 'teacher-b', groupId: 'group-b' },
  { id: 'lesson-redes', title: 'Redes de Computadores', day: 1, start: 840, end: 930, roomId: 'room-d', teacherId: 'teacher-d', groupId: 'group-d' },
  { id: 'lesson-web', title: 'Desenvolvimento Web', day: 2, start: 480, end: 570, roomId: 'room-b', teacherId: 'teacher-c', groupId: 'group-c' },
  { id: 'lesson-eng', title: 'Engenharia de Software', day: 2, start: 930, end: 1020, roomId: 'room-c', teacherId: 'teacher-a', groupId: 'group-a' },
  { id: 'lesson-test', title: 'Qualidade de Software', day: 3, start: 480, end: 570, roomId: 'room-d', teacherId: 'teacher-d', groupId: 'group-d' },
  { id: 'lesson-api', title: 'Integração de APIs', day: 3, start: 840, end: 930, roomId: 'room-a', teacherId: 'teacher-c', groupId: 'group-c' },
  { id: 'lesson-app', title: 'Programação Aplicada', day: 4, start: 600, end: 690, roomId: 'room-a', teacherId: 'teacher-a', groupId: 'group-a' },
];

export const exampleOperations: Operation[] = [
  { kind: 'create', lesson: { title: 'Projeto de Software', day: 0, start: 510, end: 600, roomId: 'room-a', teacherId: 'teacher-b', groupId: 'group-b' } },
  { kind: 'create', lesson: { title: 'Projeto de Software', day: 3, start: 600, end: 690, roomId: 'room-b', teacherId: 'teacher-b', groupId: 'group-b' } },
  { kind: 'move', lessonId: 'lesson-bd', slot: { day: 2, start: 780, end: 870, roomId: 'room-c' } },
];
