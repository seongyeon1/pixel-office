// Local calendar day, YYYY-MM-DD: the server buckets tokens by it and the client reads today's.
export const dayKey = (d: Date) => d.toLocaleDateString('sv-SE');
export const formatTokens = (n: number) =>
  n.toLocaleString('ko-KR', { notation: 'compact', maximumFractionDigits: 1 });
