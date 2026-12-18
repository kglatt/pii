import type { Listing, Profile } from './types';

/**
 * Match scoring, ported from the proof of concept (poc/removal_agent.py). It is
 * deliberately conservative: a wrong-person removal request is worse than a missed
 * listing, so only a strong match is acted on and a doubtful one is put to the user.
 */

/** Act on a listing at this many points or more. */
export const HIGH = 80;
/** Ask the user from this many points up to HIGH. */
export const ASK = 50;

const norm = (s: string) => s.trim().toLowerCase();
const splitList = (s: string) => s.split(';').map(norm).filter(Boolean);

export interface Score {
  points: number;
  why: string[];
}

export function scoreListing(profile: Profile, listing: Listing): Score {
  const tokens = listing.name.replaceAll('.', '').split(/\s+/).filter(Boolean).map(norm);
  const first = norm(profile.first);
  const last = norm(profile.last);
  let points = 0;
  const why: string[] = [];

  if (tokens.length > 0 && tokens[0] === first && tokens[tokens.length - 1] === last) {
    points += 40;
    why.push('name +40');
    const initial = norm(profile.middleInitial);
    if (tokens.length === 3 && initial && !(tokens[1] ?? '').startsWith(initial)) {
      points -= 25;
      why.push('different middle initial -25');
    }
  }

  const myCities = new Set(profile.cities.map(norm));
  if (splitList(listing.cities).some((c) => myCities.has(c))) {
    points += 25;
    why.push('city +25');
  }

  const age = listing.age.trim();
  if (profile.age !== null && /^\d+$/.test(age) && Math.abs(Number(age) - profile.age) <= 1) {
    points += 15;
    why.push('age +15');
  }

  const myRelatives = new Set(profile.relatives.map(norm));
  if (splitList(listing.relatives).some((r) => myRelatives.has(r))) {
    points += 20;
    why.push('relative +20');
  }

  return { points: Math.max(points, 0), why };
}

export type Plan = { kind: 'act' | 'ask' | 'skip'; points: number; why: string[] };

export function planListing(profile: Profile, listing: Listing, high = HIGH, ask = ASK): Plan {
  const { points, why } = scoreListing(profile, listing);
  return { kind: points >= high ? 'act' : points >= ask ? 'ask' : 'skip', points, why };
}
