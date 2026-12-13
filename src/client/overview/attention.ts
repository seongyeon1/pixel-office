import { useEffect, useRef } from 'react';
import type { ObservedSession, Run } from '../../shared/contracts';

const KEY = 'pixel.chime';
export const chimeEnabled = () => localStorage.getItem(KEY) !== 'off';
export const setChimeEnabled = (on: boolean) => localStorage.setItem(KEY, on ? 'on' : 'off');

const waitingRun = (r: Run) => r.status === 'waiting_approval' || r.status === 'waiting_input';
// Every wait open right now; guesses (a silent tool) never ring, they can be wrong.
// App-run requests come through the app, not the session log, so runs are read too.
export const openWaits = (sessions: ObservedSession[], runs: Run[]) => [
  ...sessions.filter((s) => s.attention?.certain).map((s) => `${s.id}@${s.attention!.since}`),
  ...runs.filter(waitingRun).map((r) => `run:${r.id}@${r.status}`),
];

function ring() {
  try {
    const ctx = new AudioContext();
    // Two short square-wave notes, an 8-bit "ding-dong".
    [880, 660].forEach((hz, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = hz;
      gain.gain.setValueAtTime(0.06, ctx.currentTime + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.14 + 0.13);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.14);
      osc.stop(ctx.currentTime + i * 0.14 + 0.14);
    });
    setTimeout(() => void ctx.close(), 600);
  } catch {
    /* No audio device or autoplay blocked: the tab title still shows the count. */
  }
}

// Tab title carries how many sessions wait on a person; a new wait rings once.
export function useAttentionAlert(sessions: ObservedSession[], runs: Run[], ready: boolean) {
  const known = useRef<Set<string> | null>(null);
  const title = useRef(document.title);
  // A managed session of a waiting run is the same wait, so it is not counted twice.
  const runIds = new Set(runs.filter(waitingRun).map((r) => r.id));
  const waiting =
    sessions.filter((s) => s.attention && !(s.managed && runIds.has(s.managed.runId))).length +
    runIds.size;
  useEffect(() => {
    document.title = waiting ? `(${waiting}) ${title.current}` : title.current;
  }, [waiting]);
  useEffect(() => {
    if (!ready) return;
    const open = openWaits(sessions, runs);
    // The first snapshot after opening is the baseline, not news. Only open waits are kept, so
    // a run that resumes and then asks again rings again.
    if (known.current && open.some((key) => !known.current!.has(key)) && chimeEnabled()) ring();
    known.current = new Set(open);
  }, [sessions, runs, ready]);
}
