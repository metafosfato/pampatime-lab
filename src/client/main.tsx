import { StrictMode, useCallback, useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowDown, ArrowRight, ArrowUpRight, CalendarDays, Check, CheckCircle2, ChevronDown, CircleAlert, Code2, GitPullRequest, GraduationCap, History, Layers3, LockKeyhole, LogOut, RefreshCw, ShieldCheck, Sparkles, X } from 'lucide-react';
import '@fontsource-variable/dm-sans';
import '@fontsource-variable/manrope';
import { catalog, days, formatTime, groupName, roomName, teacherName, type Lesson, type Review, type ReviewedProposal, type Workspace } from '../shared';
import { layoutDay } from './layout';
import './styles.css';

const hours = Array.from({ length: 10 }, (_, index) => 8 + index);
const shortId = (id: string) => id.slice(0, 8);
const sessionText = { OPEN: 'Em elaboração', READY: 'Aguardando revisão', MERGED: 'Aplicada', DISCARDED: 'Descartada' };

class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly retryAfter?: number) {
    super(message);
  }
}

async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...(body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    credentials: 'same-origin',
  });
  const payload = await response.json();
  if (!response.ok) {
    const retryHeader = Number.parseInt(response.headers.get('retry-after') ?? '', 10);
    const retryAfter = Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader : undefined;
    if (Array.isArray(payload.error?.details) && payload.error.details[0]?.message) {
      throw new ApiError(`${payload.error.message} ${payload.error.details[0].message}`, response.status, retryAfter);
    }
    throw new ApiError(payload.error?.message ?? 'Não foi possível concluir a operação.', response.status, retryAfter);
  }
  return payload as T;
}

function Calendar({ lessons, version }: { lessons: Lesson[]; version: number }) {
  const [room, setRoom] = useState('all');
  const [group, setGroup] = useState('all');
  const [focused, setFocused] = useState<Lesson | null>(null);
  const filtered = lessons.filter(lesson => (room === 'all' || lesson.roomId === room) && (group === 'all' || lesson.groupId === group));
  return <section className="calendar-section" aria-label="Grade oficial">
    <div className="calendar-toolbar">
      <div className="section-title"><CalendarDays size={19} /><h2>Grade oficial</h2><span className="version-label">v{version}</span></div>
      <div className="filter-row">
        <div className="select-wrap"><label className="sr-only" htmlFor="room-filter">Filtrar sala</label><select id="room-filter" value={room} onChange={event => setRoom(event.target.value)}><option value="all">Todas as salas</option>{catalog.rooms.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select><ChevronDown size={14} /></div>
        <div className="select-wrap"><label className="sr-only" htmlFor="group-filter">Filtrar turma</label><select id="group-filter" value={group} onChange={event => setGroup(event.target.value)}><option value="all">Todas as turmas</option>{catalog.groups.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select><ChevronDown size={14} /></div>
      </div>
    </div>
    <div className="week-overflow">
      <div className="week-grid">
        <div className="week-head"><span className="time-zone">Horário</span>{days.map((day, index) => <div className="day-head" key={day}><strong>{day}</strong><span>0{index + 1}</span></div>)}</div>
        <div className="week-body">
          <div className="time-column">{hours.map(hour => <div className="hour" key={hour}>{hour}:00</div>)}</div>
          {days.map((day, dayIndex) => <div className="day-column" key={day} aria-label={day}>
            {hours.map(hour => <div key={hour} className="hour-line" />)}
            {layoutDay(filtered.filter(lesson => lesson.day === dayIndex)).map(({ lesson, lane, lanes }) => {
              const groupColor = catalog.groups.find(item => item.id === lesson.groupId)?.color ?? 'mint';
              return <button key={lesson.id} className={`lesson ${groupColor}`} onClick={() => setFocused(lesson)} style={{ top: `${(lesson.start - 480) / 600 * 100}%`, height: `${(lesson.end - lesson.start) / 600 * 100}%`, left: `calc(${100 * lane / lanes}% + 4px)`, width: `calc(${100 / lanes}% - 8px)`, right: 'auto' }} title={`${lesson.title} · ${formatTime(lesson.start)}–${formatTime(lesson.end)} · ${roomName(lesson.roomId)}`}>
                <span className="lesson-time">{formatTime(lesson.start)} – {formatTime(lesson.end)}</span><strong>{lesson.title}</strong><span>{roomName(lesson.roomId)} · {groupName(lesson.groupId)}</span>
              </button>;
            })}
          </div>)}
        </div>
      </div>
    </div>
    <div className="legend"><span><span className="legend-dot official" /> Aulas publicadas</span>{catalog.groups.map(item => <span key={item.id}><i className={`legend-dot ${item.color}`} />{item.name}</span>)}</div>
    {focused && <div className="lesson-detail" role="dialog" aria-label="Detalhes da aula"><div><span className="eyebrow">Aula oficial</span><h3>{focused.title}</h3><p>{days[focused.day]} · {formatTime(focused.start)}–{formatTime(focused.end)} · {roomName(focused.roomId)}</p><p>{teacherName(focused.teacherId)} · {groupName(focused.groupId)}</p></div><button className="icon-button" aria-label="Fechar detalhes" onClick={() => setFocused(null)}><X size={17}/></button></div>}
  </section>;
}

function LessonSummary({ lesson }: { lesson: Lesson }) {
  return <div className="lesson-summary"><strong>{lesson.title}</strong><span>{days[lesson.day]} · {formatTime(lesson.start)}–{formatTime(lesson.end)}</span><span>{roomName(lesson.roomId)} · {teacherName(lesson.teacherId)} · {groupName(lesson.groupId)}</span></div>;
}

function ProposalCard({ proposal, selected, canSelect, toggle }: { proposal: ReviewedProposal; selected: boolean; canSelect: boolean; toggle: () => void }) {
  const blocked = proposal.conflicts.length > 0;
  return <article className={`proposal ${blocked ? 'blocked' : ''} ${selected ? 'chosen' : ''}`}>
    <div className="proposal-top">
      {canSelect ? <input type="checkbox" aria-label={`Selecionar ${proposal.after.title} ${days[proposal.after.day]} ${formatTime(proposal.after.start)}`} checked={selected} disabled={blocked} onChange={toggle} /> : <span className="proposal-marker">{proposal.status === 'APPROVED' ? <Check size={13}/> : proposal.status === 'REJECTED' ? <X size={13}/> : <GitPullRequest size={13}/>}</span>}
      <span className="proposal-kind">{proposal.operation.kind === 'move' ? 'Remanejamento' : 'Nova aula'}</span>
      <span className={`proposal-status ${blocked ? 'danger' : proposal.status === 'REJECTED' ? 'muted' : 'ok'}`}>{proposal.status === 'APPROVED' ? 'Aplicada' : proposal.status === 'REJECTED' ? 'Rejeitada' : blocked ? 'Conflito' : 'Disponível'}</span>
    </div>
    {proposal.before && <div className="before"><span className="field-label">Antes</span><LessonSummary lesson={proposal.before} /><ArrowDown size={13} className="change-arrow" /></div>}
    <div className="after"><span className="field-label">{proposal.before ? 'Depois' : 'Proposta'}</span><LessonSummary lesson={proposal.after} /></div>
    {blocked && <div role="status" className="conflict-message"><CircleAlert size={15}/><span>{proposal.conflicts.map(conflict => conflict.message).join(' ')}</span></div>}
  </article>;
}

function ReviewPanel({ session, selected, toggle, reviewer, loading, onSimulate, onApprove, onDiscard }: { session?: Review; selected: string[]; toggle: (id: string) => void; reviewer: boolean; loading: boolean; onSimulate: () => void; onApprove: () => void; onDiscard: () => void }) {
  const reviewable = session?.state === 'READY' && !session.stale;
  const finished = session?.state === 'MERGED' || session?.state === 'DISCARDED';
  return <aside className="review-panel" aria-label="Sessão de revisão">
    <div className="review-header"><div className="section-title"><GitPullRequest size={20}/><h2>Revisão MCP</h2></div><span className="human-tag"><ShieldCheck size={14}/> Revisão humana</span></div>
    {!session ? <div className="empty-review"><div className="empty-icon"><Sparkles size={28}/></div><h3>Uma nova proposta começa aqui.</h3><p>Simule um agente MCP para propor alterações à grade. Você pode conferir os conflitos e escolher o que publicar.</p><button className="primary-button wide" onClick={onSimulate} disabled={loading}><Sparkles size={16}/> {loading ? 'Consultando MCP…' : 'Simular agente MCP'}</button><div className="step-path"><span>Consulta</span><ArrowRight size={13}/><span>Propostas</span><ArrowRight size={13}/><span>Revisão</span></div></div> : <>
      <div className="session-head"><div><span className="eyebrow">SESSÃO {shortId(session.id)}</span><h3>{session.title}</h3><span className="session-sub">Base v{session.baseVersion} · revisão {session.revision}</span></div><span className={`pill ${session.state === 'READY' ? 'amber' : 'neutral'}`}>{sessionText[session.state]}</span></div>
      {session.stale && <div className="notice"><CircleAlert size={16}/> A grade mudou depois desta sessão. Descarte e inicie uma nova.</div>}
      {finished && <div className="finished-note"><CheckCircle2 size={18}/><span>{session.state === 'MERGED' ? 'Alterações escolhidas publicadas na grade oficial.' : 'Sessão encerrada sem alterações.'}</span></div>}
      <div className="proposals-heading"><span>{session.proposals.length} propostas</span>{reviewable && <span>{selected.length} selecionadas</span>}</div>
      <div className="proposals-list">{session.proposals.map(proposal => <ProposalCard key={proposal.id} proposal={proposal} selected={selected.includes(proposal.id)} canSelect={Boolean(reviewable)} toggle={() => toggle(proposal.id)}/>)}</div>
      {reviewable && <div className="review-actions"><div className="approval-hint"><LockKeyhole size={14}/>{reviewer ? 'Sua seleção será aplicada em uma única transação.' : 'A publicação exige entrada como revisor.'}</div><button className="primary-button wide" disabled={!selected.length || loading} onClick={onApprove}><Check size={17}/>{reviewer ? `Aprovar ${selected.length} ${selected.length !== 1 ? 'alterações' : 'alteração'}` : 'Entrar para aprovar'}</button><button className="text-button wide" disabled={loading} onClick={onDiscard}>Descartar sessão</button></div>}
      {!reviewable && !finished && <button className="secondary-button wide" disabled={loading} onClick={onDiscard}>Descartar sessão</button>}
      {finished && <button className="secondary-button wide" disabled={loading} onClick={onSimulate}><Sparkles size={15}/> Simular nova sessão</button>}
    </>}
    <div className="review-bottom"><Code2 size={15}/><span>Agente propõe. Revisor decide.</span></div>
  </aside>;
}

function LoginDialog({ onClose, onLogin }: { onClose: () => void; onLogin: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [waitSeconds, setWaitSeconds] = useState(0);
  useEffect(() => { const listener = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); }; window.addEventListener('keydown', listener); return () => window.removeEventListener('keydown', listener); }, [onClose]);
  useEffect(() => {
    if (waitSeconds <= 0) return;
    const handle = setTimeout(() => setWaitSeconds(current => Math.max(0, current - 1)), 1000);
    return () => clearTimeout(handle);
  }, [waitSeconds]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (waitSeconds > 0) return;
    setBusy(true); setError('');
    try { await api('/reviewer/login', { code }); onLogin(); }
    catch (err) {
      if (err instanceof ApiError && err.status === 429 && err.retryAfter) setWaitSeconds(err.retryAfter);
      setError(err instanceof Error ? err.message : 'Falha na autenticação.');
    }
    finally { setBusy(false); }
  }
  const errorText = waitSeconds > 0 ? `Muitas tentativas de entrada. Aguarde ${waitSeconds}s para tentar novamente.` : error;
  return <div className="modal-backdrop" onClick={onClose}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="login-title" onClick={event => event.stopPropagation()}><div className="modal-header"><div className="empty-icon"><ShieldCheck size={24}/></div><button className="icon-button" aria-label="Fechar entrada" onClick={onClose}><X size={20}/></button></div><h2 id="login-title">Entrar como revisor</h2><p>Aprovações são autorizadas com a credencial de revisão impressa no terminal do servidor. O token MCP permite somente consultar e propor.</p><form onSubmit={submit}><label htmlFor="review-code">Código do revisor</label><input id="review-code" type="password" autoFocus autoComplete="current-password" value={code} onChange={event => setCode(event.target.value)} required placeholder="Código do terminal" />{errorText && <p className="form-error" role="alert">{errorText}</p>}<button className="primary-button wide" disabled={busy || waitSeconds > 0}>{busy ? 'Validando…' : waitSeconds > 0 ? `Aguarde ${waitSeconds}s` : 'Entrar'}</button></form></section></div>;
}

function App() {
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [flash, setFlash] = useState('');
  const [login, setLogin] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const session = workspace?.sessions.find(item => item.id === sessionId) ?? workspace?.sessions[0];
  const refresh = useCallback(async () => { const data = await api<Workspace>('/workspace'); setWorkspace(data); return data; }, []);
  useEffect(() => { void refresh().catch(err => setError(err.message)); }, [refresh]);
  useEffect(() => { setSelected(session?.proposals.filter(item => item.status === 'PENDING' && !item.conflicts.length).map(item => item.id) ?? []); }, [session?.id, session?.revision, session?.state, session?.stale]);
  useEffect(() => { if (!flash) return; const handle = setTimeout(() => setFlash(''), 5000); return () => clearTimeout(handle); }, [flash]);

  async function action(task: () => Promise<void>) {
    setBusy(true); setError('');
    try { await task(); } catch (err) { setError(err instanceof Error ? err.message : 'Não foi possível concluir a operação.'); await refresh().catch(() => undefined); }
    finally { setBusy(false); }
  }
  function simulate() { void action(async () => { const result = await api<Review>('/demo/session', {}); setSessionId(result.id); await refresh(); }); }
  function approve() {
    if (!workspace?.reviewer) { setLogin(true); return; }
    if (!session) return;
    void action(async () => { await api(`/sessions/${session.id}/merge`, { revision: session.revision, selected }); await refresh(); setFlash('Grade atualizada com as alterações aprovadas.'); });
  }
  function discard() {
    if (!workspace?.reviewer) { setLogin(true); return; }
    if (!session) return;
    void action(async () => { await api(`/sessions/${session.id}/discard`, { revision: session.revision }); await refresh(); setFlash('Sessão descartada.'); });
  }
  function reset() { if (!workspace?.reviewer) { setLogin(true); return; } setResetOpen(true); }
  function confirmReset() { setResetOpen(false); void action(async () => { await api('/demo/reset', { confirm: true }); setSessionId(null); await refresh(); setFlash('O laboratório foi restaurado aos dados iniciais.'); }); }

  return <div className="app-shell">
    <header className="app-header"><a className="brand" href="/" aria-label="PampaTime Lab"><span className="brand-mark"><GraduationCap size={23}/></span><span><strong>PampaTime</strong><small>LAB DE HORÁRIOS</small></span></a><span className="header-divider"/><div className="app-context"><span className="context-icon"><Layers3 size={17}/></span><span><strong>Planejamento acadêmico</strong><small>Ambiente demonstrativo</small></span></div><div className="header-right"><span className="sandbox-tag"><span className="dot"/> Dados fictícios</span>{workspace?.reviewer ? <button className="reviewer-button" aria-label="Sair do modo revisor" onClick={() => void action(async () => { await api('/reviewer/logout', {}); await refresh(); })}><ShieldCheck size={17}/><span>Revisor ativo</span><LogOut size={14}/></button> : <button className="reviewer-button" aria-label="Entrar como revisor" onClick={() => setLogin(true)}><LockKeyhole size={16}/><span>Entrar como revisor</span></button>}</div></header>
    <main className="content">
      <div className="page-head"><div><div className="breadcrumb"><span>Laboratório</span><span>/</span><strong>Fechamento de grade</strong></div><div className="title-line"><h1>Planejamento de horários<span>.</span></h1></div><p>Organize a grade, valide conflitos e revise alterações propostas por um agente MCP.</p></div><div className="page-actions"><button className="secondary-button" onClick={reset} disabled={busy}><RefreshCw size={15}/> Restaurar demo</button><button className="primary-button" onClick={simulate} disabled={busy}><Sparkles size={17}/>{busy ? 'Processando…' : 'Simular agente MCP'}</button></div></div>
      <div className="summary-strip"><div className="summary-item"><span className="summary-icon accent"><CalendarDays size={18}/></span><div><span>Período letivo</span><strong>2027/1</strong></div></div><div className="summary-item"><span className="summary-icon"><Layers3 size={18}/></span><div><span>Grade oficial</span><strong>{workspace?.lessons.length ?? '—'} aulas <small>· v{workspace?.version ?? '—'}</small></strong></div></div><div className="summary-item"><span className="summary-icon"><GitPullRequest size={18}/></span><div><span>Propostas pendentes</span><strong>{workspace?.sessions.filter(item => item.state === 'OPEN' || item.state === 'READY').reduce((sum, item) => sum + item.proposals.length, 0) ?? 0}</strong></div></div><div className="summary-item status-summary"><span className="summary-icon shield"><ShieldCheck size={18}/></span><div><span>Publicação</span><strong>Revisão humana</strong></div></div></div>
      {error && <div className="alert" role="alert"><CircleAlert size={18}/><span>{error}</span><button className="icon-button" aria-label="Dispensar erro" onClick={() => setError('')}><X size={16}/></button></div>}
      {flash && <div className="success-alert" role="status"><CheckCircle2 size={18}/><span>{flash}</span></div>}
      <div className={`main-grid ${session ? 'has-session' : ''}`}><div className="schedule-column"><Calendar lessons={workspace?.lessons ?? []} version={workspace?.version ?? 1}/><section className="activity"><div className="section-title"><History size={19}/><h2>Histórico de atividade</h2></div>{workspace?.audit.length ? <ul className="activity-list">{workspace.audit.slice(0, 5).map(entry => <li key={entry.id}><span className={`activity-icon ${entry.actor === 'Revisor' ? 'human' : ''}`}>{entry.actor === 'Revisor' ? <ShieldCheck size={16}/> : <Code2 size={16}/>}</span><div><strong>{entry.text}</strong><span>{entry.actor} · {new Date(entry.at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span></div></li>)}</ul> : <p className="activity-empty">As operações do agente e do revisor aparecerão aqui.</p>}</section></div><ReviewPanel session={session} selected={selected} toggle={id => setSelected(items => items.includes(id) ? items.filter(item => item !== id) : [...items, id])} reviewer={workspace?.reviewer ?? false} loading={busy} onSimulate={simulate} onApprove={approve} onDiscard={discard}/></div>
      <footer className="footer"><span>PampaTime Lab · demonstração independente.</span><a href="https://github.com/metafosfato" target="_blank" rel="noreferrer">Portfólio de Pedro Araújo <ArrowUpRight size={14}/></a></footer>
    </main>
    {login && <LoginDialog onClose={() => setLogin(false)} onLogin={() => { setLogin(false); void refresh(); setFlash('Acesso de revisor ativado. Você já pode aprovar.'); }}/>}
    {resetOpen && <div className="modal-backdrop" onClick={() => setResetOpen(false)}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="reset-title" onClick={event => event.stopPropagation()}><div className="modal-header"><div className="empty-icon"><RefreshCw size={23}/></div><button className="icon-button" aria-label="Fechar confirmação" onClick={() => setResetOpen(false)}><X size={19}/></button></div><h2 id="reset-title">Restaurar dados fictícios?</h2><p>As propostas, revisões e aulas criadas neste laboratório serão substituídas pelo cenário de demonstração inicial.</p><button className="primary-button wide" onClick={confirmReset}>Restaurar demonstração</button><button className="text-button wide" onClick={() => setResetOpen(false)}>Cancelar</button></section></div>}
  </div>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
