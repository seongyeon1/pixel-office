import { expect, test } from 'vitest';
import { describeAction } from '../src/shared/actions.js';

const tool = (title: string, activity: any, detail: string) =>
  ({ kind: 'tool', title, activity, detail }) as const;

test('describes the running tool in a short sentence', () => {
  expect(describeAction(tool('Read', 'reading', '/repo/src/README.md'))).toBe('README.md 읽는 중');
  expect(describeAction(tool('Grep', 'reading', 'TODO|FIXME'))).toBe("'TODO|FIXME' 찾는 중");
  expect(describeAction(tool('Edit', 'editing', '/repo/a/b.ts'))).toBe('b.ts 수정 중');
  expect(
    describeAction(
      tool('apply_patch', 'editing', '*** Begin Patch\n*** Update File: src/x.ts\n@@'),
    ),
  ).toBe('x.ts 수정 중');
  expect(describeAction(tool('Bash', 'executing', 'npm test'))).toBe('npm test 실행 중');
  expect(describeAction(tool('Bash', 'executing', 'x'.repeat(40)))).toHaveLength(33);
  expect(describeAction(tool('WebFetch', 'responding', 'https://a.b'))).toBe('WebFetch 사용 중');
});

test('says nothing when the latest event is not a running tool', () => {
  expect(describeAction(undefined)).toBeUndefined();
  expect(
    describeAction({ kind: 'result', activity: 'responding', title: '도구 결과', detail: '' }),
  ).toBeUndefined();
});

test('open waits cover certain session waits and waiting app runs', async () => {
  const { openWaits } = await import('../src/client/overview/attention.js');
  const s = (id: string, certain: boolean, since = 't1') =>
    ({ id, attention: { kind: 'question', certain, since } }) as any;
  const r = (id: string, status: string) => ({ id, status }) as any;
  expect(
    openWaits([s('a', true), s('c', false)], [r('x', 'waiting_approval'), r('y', 'running')]),
  ).toEqual(['a@t1', 'run:x@waiting_approval']);
  // The same session asking again later is a different wait.
  expect(openWaits([s('a', true, 't2')], [])).toEqual(['a@t2']);
});
