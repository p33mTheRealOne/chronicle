export const VERDICTS = ['support', 'refute', 'insufficient'];

// Content status from reviews by *trusted* reviewers only (the relay publishes its reviewer list).
// Latest review per reviewer counts. A signature proves who said it, not that it is true.
export function computeStatus(reviews, trusted, threshold = 3) {
  const latest = new Map();
  for (const r of reviews) {
    if (!trusted.has(r.author)) continue;
    const p = latest.get(r.author);
    if (!p || r.created_at > p.created_at) latest.set(r.author, r);
  }
  let support = 0, refute = 0, insufficient = 0;
  for (const r of latest.values()) { if (r.verdict === 'support') support++; else if (r.verdict === 'refute') refute++; else insufficient++; }
  let status = 'unverified';
  if (refute >= 2 || (refute >= 1 && refute >= support)) status = 'disputed';
  else if (support >= threshold) status = 'verified';
  else if (support + refute + insufficient > 0) status = 'in_review';
  return { status, support, refute, insufficient, threshold };
}
