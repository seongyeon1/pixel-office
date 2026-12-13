import type { ObservedEvent } from './contracts.js';

const short = (s: string, n = 28) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const base = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? path;

// What a session is doing right now, from its latest tool call: "README.md 읽는 중".
// Undefined when the latest event is not a running tool; callers fall back to the activity label.
export function describeAction(
  e: Pick<ObservedEvent, 'kind' | 'activity' | 'title' | 'detail'> | undefined,
): string | undefined {
  if (!e || e.kind !== 'tool') return undefined;
  const patched = /\*\*\* (?:Update|Add|Delete) File: (.+)/.exec(e.detail)?.[1];
  const d = (patched ?? e.detail).split('\n')[0].trim();
  if (e.activity === 'editing') return d ? `${short(base(d))} 수정 중` : '코드 수정 중';
  if (e.activity === 'reading')
    return !d
      ? '자료 확인 중'
      : /grep|glob|search|find/i.test(e.title)
        ? `'${short(d, 20)}' 찾는 중`
        : `${short(base(d))} 읽는 중`;
  if (e.activity === 'executing') return d ? `${short(d)} 실행 중` : '명령 실행 중';
  return `${short(e.title, 20)} 사용 중`;
}
