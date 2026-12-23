import type { ModerationFlag } from '../shared/types.js';

const PATTERNS: { category: ModerationFlag['category']; regex: RegExp }[] = [
  {
    category: 'explicit',
    regex: /\b(nsfw|explicit|erotic|sensual|nude|undress)\b/gi,
  },
  {
    category: 'violence',
    regex: /\b(kill|murder|bloodshed|torture|slaughter|weaponize)\b/gi,
  },
  {
    category: 'insult',
    regex: /\b(idiot|moron|pathetic|worthless|stupid)\b/gi,
  },
];

/**
 * Local-only heuristic content flagger inspired by RQ3 of arXiv:2601.14324v1
 * (explicit, violence, insult categories). Runs 100% locally with zero cloud calls.
 */
export function analyzeLocalModeration(text: string): ModerationFlag[] {
  const flags: ModerationFlag[] = [];
  for (const { category, regex } of PATTERNS) {
    const matches = Array.from(new Set((text.match(regex) || []).map((m) => m.toLowerCase())));
    if (matches.length > 0) {
      flags.push({ category, matched: matches });
    }
  }
  return flags;
}
