import { Bell, BellOff } from 'lucide-react';
import { PixelWorker } from '../office/PixelWorker';
import { repositoryName } from '../components/RepositoryList';
import { InteractionPanel } from '../components/InteractionPanel';
import { api } from '../api';
import { chimeEnabled, setChimeEnabled } from './attention';
import { useEffect, useState } from 'react';
import type { Answer, Interaction, RunStatus } from '../../shared/contracts';
import type { ProjectRoom, ProjectWorker } from './projects';

const ago = (iso: string, now: number) => {
  const min = Math.floor((now - Date.parse(iso)) / 60000);
  return min < 1 ? '방금' : min < 60 ? `${min}분` : `${Math.floor(min / 60)}시간`;
};

// An app run's pending approvals and questions, answered right on the board.
// Refetched on the clock too: answering one of two requests, or answering elsewhere, keeps the status.
function RunRequests({
  runId,
  status,
  clock,
}: {
  runId: string;
  status: RunStatus;
  clock: number;
}) {
  const [pending, setPending] = useState<Interaction[]>([]);
  useEffect(() => {
    let live = true;
    api<{ interactions: Interaction[] }>(`/runs/${runId}`)
      .then((r) => live && setPending(r.interactions))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [runId, status, clock]);
  return pending.map((req) => (
    <InteractionPanel
      key={req.id}
      request={req}
      onAnswer={async (a: Answer) => {
        await api(`/interactions/${req.id}/answer`, a);
        setPending((list) => list.filter((i) => i.id !== req.id));
      }}
    />
  ));
}

// Orchestration inbox beside the floor: who needs a person first, then reports, then work.
export function AttentionBoard({
  rooms,
  clock,
  onOpen,
}: {
  rooms: ProjectRoom[];
  clock: number;
  onOpen: (root: string, worker: ProjectWorker) => void;
}) {
  const [chime, setChime] = useState(chimeEnabled);
  // Each group shows a few rows so a pile of reports cannot push the floor away.
  const [expanded, setExpanded] = useState<string[]>([]);
  // On a phone the board sits above the floor; only who waits on a person is listed up front.
  const [narrow] = useState(() => matchMedia('(max-width: 1100px)').matches);
  const base = (key: string) => (narrow && key !== 'waiting' ? 0 : 5);
  const limitOf = (key: string) => (expanded.includes(key) ? Infinity : base(key));
  const workers = rooms.flatMap((r) => r.workers);
  const since = (w: ProjectWorker) => w.session?.attention?.since ?? w.updatedAt;
  const groups = [
    {
      key: 'waiting',
      title: '응답 필요',
      empty: '기다리는 동료가 없어요.',
      rows: workers.filter((w) => w.waiting).sort((a, b) => since(a).localeCompare(since(b))),
    },
    {
      key: 'report',
      title: '보고',
      empty: '새 보고가 없어요.',
      rows: workers
        .filter((w) => w.mark === 'report')
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    },
    {
      key: 'working',
      title: '진행 중',
      empty: '지금 일하는 동료가 없어요.',
      rows: workers
        .filter((w) => w.active && !w.waiting && !w.parentId)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    },
  ];
  return (
    <aside className="attention-board" aria-label="동료 현황 보드">
      <header>
        <h2>지금 할 일</h2>
        <button
          className="attention-chime"
          aria-pressed={chime}
          title="새로 응답이 필요해지면 알림음을 울려요"
          onClick={() => {
            setChimeEnabled(!chime);
            setChime(!chime);
          }}
        >
          {chime ? <Bell size={14} /> : <BellOff size={14} />}
          알림음 {chime ? '켜짐' : '꺼짐'}
        </button>
      </header>
      {groups.map((g) => (
        <section key={g.key} className={`attention-group ${g.key}`} aria-label={g.title}>
          <h3>
            {g.title} <b>{g.rows.length}</b>
          </h3>
          {g.rows.length ? (
            <ul>
              {g.rows.slice(0, limitOf(g.key)).map((w) => (
                <li key={w.id}>
                  <button
                    aria-label={`${g.title} ${w.provider === 'codex' ? 'Codex' : 'Claude'} ${w.label} 열기`}
                    onClick={() => onOpen(w.root, w)}
                  >
                    <span className="attention-face" aria-hidden="true">
                      <PixelWorker provider={w.provider} identity={w.identity} />
                    </span>
                    <span className="attention-text">
                      <strong>
                        {w.label} <small>{repositoryName(w.root)}</small>
                      </strong>
                      <span>{w.caption}</span>
                      {w.prompt && <em>{w.prompt}</em>}
                    </span>
                    <time dateTime={since(w)}>{ago(since(w), clock)}</time>
                  </button>
                  {g.key === 'waiting' &&
                    w.run &&
                    g.rows.find((o) => o.run?.id === w.run!.id) === w && (
                      <RunRequests runId={w.run.id} status={w.run.status} clock={clock} />
                    )}
                </li>
              ))}
            </ul>
          ) : null}
          {g.rows.length > base(g.key) && (
            <button
              className="attention-more"
              aria-expanded={expanded.includes(g.key)}
              onClick={() =>
                setExpanded((keys) =>
                  keys.includes(g.key) ? keys.filter((k) => k !== g.key) : [...keys, g.key],
                )
              }
            >
              {expanded.includes(g.key)
                ? '접기'
                : base(g.key)
                  ? `${g.rows.length - 5}명 더 보기`
                  : `${g.rows.length}명 보기`}
            </button>
          )}
          {!g.rows.length && <p>{g.empty}</p>}
        </section>
      ))}
    </aside>
  );
}
