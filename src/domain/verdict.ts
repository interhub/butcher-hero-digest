import type { SourceCheck, Verdict } from './types.ts';

export function decideVerdict(hasPublications: boolean, checks: SourceCheck[]): Verdict {
  if (hasPublications) return 'has_publications';
  const live = checks.filter((check) => check.mode === 'live');
  const allChecked = live.length > 0 && live.every((check) => check.status === 'ok');
  return allChecked ? 'no_new_publications' : 'incomplete';
}
