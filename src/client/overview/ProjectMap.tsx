import { useEffect, useMemo, useState } from 'react';
import { FolderPlus, Map, Search } from 'lucide-react';
import type { Department, ObservationSnapshot, ProjectSummary } from '../../shared/contracts';
import { repositoryName } from '../components/RepositoryList';
import { projectRooms, shownOnFloor, type ProjectWorker } from './projects';
import './project-map.css';
import { RetiredSessions } from '../components/RetiredSessions';
import { FloorMap } from '../floor/FloorMap';
import { byDepartment, departmentOf, OTHER } from '../floor/departments';
import { DepartmentPanel } from './DepartmentPanel';
import { AttentionBoard } from './AttentionBoard';
import { api } from '../api';
import { markSeen, useSeenReports } from '../floor/seen';
import { useClock } from '../floor/clock';
import { dayKey, formatTokens } from '../../shared/tokens';
const since = (iso: string, now: number) => {
  const min = Math.max(1, Math.round((now - Date.parse(iso)) / 60000));
  return min < 60
    ? `${min}분 전`
    : min < 1440
      ? `${Math.round(min / 60)}시간 전`
      : `${Math.round(min / 1440)}일 전`;
};
export function ProjectMap({
  projects,
  observation,
  onOpen,
  onConnect,
  onRestore,
  onRoomsChanged,
}: {
  projects: ProjectSummary[];
  observation: ObservationSnapshot;
  onOpen: (root: string, worker?: ProjectWorker) => void;
  onConnect: () => void;
  onRestore: (id: string) => Promise<void>;
  // Asks the app to fetch observation and projects again after rooms were merged or split.
  onRoomsChanged: () => void;
}) {
  const [query, setQuery] = useState('');
  const [onlyActive, setOnlyActive] = useState(false);
  const clock = useClock();
  const [aliases, setAliases] = useState<{ source: string; target: string }[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [department, setDepartment] = useState('');
  const loadDepartments = () =>
    api<Department[]>('/departments')
      .then(setDepartments)
      .catch(() => {});
  useEffect(() => {
    void loadDepartments();
  }, []);
  const departmentName = (id: string) =>
    id === OTHER ? '기타' : (departments.find((d) => d.id === id)?.name ?? '기타');
  const departmentFor = useMemo(() => {
    if (!departments.length) return undefined;
    return (root: string) => {
      const id = departmentOf(root, departments);
      return { id, name: departmentName(id) };
    };
  }, [departments]);
  const loadAliases = () =>
    api<{ source: string; target: string }[]>('/rooms/aliases')
      .then(setAliases)
      .catch(() => {});
  useEffect(() => {
    void loadAliases();
  }, []);
  // The next observation poll moves the sessions; the alias list updates the chips right away.
  const merging = {
    roots: [] as string[],
    aliases,
    onMerge: async (source: string, target: string) => {
      await api('/rooms/merge', { source, target });
      await loadAliases();
      onRoomsChanged();
    },
    onSplit: async (source: string) => {
      await api('/rooms/split', { source });
      await loadAliases();
      onRoomsChanged();
    },
  };
  const seen = useSeenReports();
  const rooms = useMemo(
    () => projectRooms(projects, observation.sessions, { now: clock, seen }),
    [projects, observation.sessions, clock, seen],
  );
  const needle = query.trim().toLocaleLowerCase();
  const visible = useMemo(
    () =>
      byDepartment(rooms, departments).filter(
        (room) =>
          shownOnFloor(room) &&
          (!department || departmentOf(room.root, departments) === department) &&
          (!onlyActive || room.activeCount > 0) &&
          room.root.toLocaleLowerCase().includes(needle),
      ),
    [rooms, onlyActive, needle, departments, department],
  );
  const roster = useMemo(() => rooms.flatMap((r) => r.workers.map((w) => w.id)), [rooms]);
  const onDuty = roster.length;
  const today = dayKey(new Date());
  const todayTokens = observation.sessions.reduce(
    (sum, s) => sum + (s.tokens?.byDay[today] ?? 0),
    0,
  );
  const departed = visible
    .flatMap((room) => room.offDuty)
    .filter((w) => w.session && clock - Date.parse(w.updatedAt) < 86400000)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const open = (root: string, worker?: ProjectWorker) => {
    if (worker?.session) markSeen(worker.session);
    onOpen(root, worker);
  };
  return (
    <main className="project-map-page">
      <div className="project-map-heading">
        <h1>전체 맵</h1>
        <div className="project-map-summary" aria-label="전체 프로젝트 현황">
          <span>
            프로젝트 <strong>{rooms.length}</strong>
          </span>
          <span>
            근무 중 <strong>{onDuty}</strong>
          </span>
          <span title="관측 중인 Claude·Codex 세션 기록에서 센 오늘 토큰(입력·캐시·출력 합계)">
            오늘 토큰 <strong>{formatTokens(todayTokens)}</strong>
          </span>
          <small>
            {observation.scanning
              ? '세션 찾는 중…'
              : observation.scannedAt
                ? `${new Date(observation.scannedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })} 관측`
                : '관측 준비 중'}
          </small>
        </div>
        <button onClick={onConnect}>
          <FolderPlus size={17} />
          프로젝트 연결
        </button>
      </div>
      <div className="project-map-controls">
        <label className="project-map-search">
          <Search size={17} />
          <input
            aria-label="전체 맵 프로젝트 검색"
            placeholder="프로젝트 이름이나 경로 검색"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <label className="project-map-filter">
          <input
            type="checkbox"
            checked={onlyActive}
            onChange={(e) => setOnlyActive(e.target.checked)}
          />
          활동 있는 프로젝트만
        </label>
        {departments.length > 0 && (
          <select
            className="project-map-model"
            aria-label="부서로 방 거르기"
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
          >
            <option value="">모든 부서</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
            <option value={OTHER}>기타</option>
          </select>
        )}
      </div>
      <DepartmentPanel departments={departments} onChanged={loadDepartments} />
      {observation.warnings.length > 0 && (
        <details className="project-map-warnings">
          <summary>세션 감지 안내</summary>
          {observation.warnings.map((w) => (
            <p key={w}>{w}</p>
          ))}
        </details>
      )}
      <div className="project-map-body">
        {visible.length ? (
          <FloorMap
            rooms={visible}
            departmentOf={departmentFor}
            merging={{ ...merging, roots: rooms.map((r) => r.root) }}
            roster={roster}
            ready={!!observation.scannedAt}
            clock={clock}
            onOpen={open}
            onOpenRoom={(root) => onOpen(root)}
          />
        ) : (
          <section className="project-map-empty">
            <Map size={32} />
            <h2>
              {rooms.length ? '조건에 맞는 프로젝트가 없어요' : '프로젝트를 연결해 맵을 채워보세요'}
            </h2>
            <p>
              {rooms.length
                ? '검색어나 활동 필터를 바꾸면 다른 공간도 볼 수 있어요.'
                : '연결한 폴더와 자동 감지된 에이전트 세션이 여기에 모입니다.'}
            </p>
            {!rooms.length && <button onClick={onConnect}>프로젝트 연결</button>}
          </section>
        )}
        <AttentionBoard rooms={rooms} clock={clock} onOpen={open} />
      </div>
      {departed.length > 0 && (
        <details className="departed-list">
          <summary>최근 퇴근 {departed.length}명</summary>
          <p>
            30분 넘게 활동이 없거나 터미널이 닫힌 동료예요. 다시 일을 시작하면 자동으로 출근해요.
          </p>
          <ul>
            {departed.slice(0, 12).map((w) => (
              <li key={w.id}>
                <button
                  aria-label={`퇴근한 동료 ${w.root} ${w.session!.sessionId}`}
                  onClick={() => open(w.root, w)}
                >
                  <strong>
                    {w.provider === 'codex' ? 'Codex' : 'Claude'} · {w.label}
                  </strong>
                  <span>{repositoryName(w.root)}</span>
                  <small>{since(w.updatedAt, clock)}</small>
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      <RetiredSessions sessions={observation.retired ?? []} onRestore={onRestore} />
    </main>
  );
}
