export type MemeKind = "image" | "video";

export type MemeAsset = {
  id: string;
  kind: MemeKind;
  src: string;
  poster?: string;
  alt: string;
  title: string;
};

export type BanterPick = {
  meme: MemeAsset;
  headline: string;
  subline: string;
  tone: "win" | "loss" | "hype" | "nudge";
};

export const MEME_ASSETS: Record<string, MemeAsset> = {
  "ninja-dasori": {
    id: "ninja-dasori",
    kind: "image",
    src: "/memes/ninja-dasori.jpeg",
    alt: "Ninja Dasori meme saying Nimamman ding ding",
    title: "Ninamman ding ding",
  },
  "meri-adhest": {
    id: "meri-adhest",
    kind: "image",
    src: "/memes/meri-adhest.jpeg",
    alt: "Darshan meme saying meri adhest merithiya meri",
    title: "Meri adhest merithiya",
  },
  "cheap-ansbitthu": {
    id: "cheap-ansbitthu",
    kind: "video",
    src: "/memes/cheap-ansbitthu.mp4",
    poster: "/memes/cheap-ansbitthu-poster.jpg",
    alt: "Darshan reaction video: Nanige eshtu cheap ansbitthu andre",
    title: "Thoo nimma...",
  },
  "thika-thika": {
    id: "thika-thika",
    kind: "image",
    src: "/memes/thika-thika.jpeg",
    alt: "Pikachu Darshan meme saying Thika Thika",
    title: "Thika Thika",
  },
  "swami-dasananda": {
    id: "swami-dasananda",
    kind: "image",
    src: "/memes/swami-dasananda.jpeg",
    alt: "Swami Dasananda meme saying Eddelo Ninamman, Guri mutto vargu nilbeda",
    title: "Swami Dasananda",
  },
  ninamen: {
    id: "ninamen",
    kind: "image",
    src: "/memes/ninamen.jpeg",
    alt: "Priest Darshan meme saying NINAMEN",
    title: "NINAMEN",
  },
  "en-helana-swamy": {
    id: "en-helana-swamy",
    kind: "image",
    src: "/memes/en-helana-swamy.jpeg",
    alt: "Darshan with mic meme saying En Helana Swamy inta Gaandugalige",
    title: "En Helana Swamy?",
  },
  "darshan-stare": {
    id: "darshan-stare",
    kind: "image",
    src: "/memes/darshan-stare.webp",
    alt: "Animated Darshan intense stare",
    title: "Lock in",
  },
  "merry-christmas": {
    id: "merry-christmas",
    kind: "image",
    src: "/memes/merry-christmas.jpeg",
    alt: "Darshan Santa hat meme saying Merry Adesht dina merrythiyo",
    title: "Merry, adesht dina merrythiyo",
  },
};

const BANTER_STORAGE_KEY = "smashtrack.banter";
const BANTER_SOUND_STORAGE_KEY = "smashtrack.banterSound";

const banterListeners = new Set<() => void>();
const soundListeners = new Set<() => void>();

function readBoolPref(key: string, fallback: boolean): boolean {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : raw !== "off";
  } catch {
    return fallback;
  }
}

function writeBoolPref(key: string, enabled: boolean, listeners: Set<() => void>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, enabled ? "on" : "off");
  } catch {
    // Private mode: preference still applies for this session.
  }
  for (const listener of listeners) listener();
}

export function getBanterEnabled(): boolean {
  return readBoolPref(BANTER_STORAGE_KEY, true);
}

export function setBanterEnabled(enabled: boolean): void {
  writeBoolPref(BANTER_STORAGE_KEY, enabled, banterListeners);
}

export function subscribeBanter(listener: () => void): () => void {
  banterListeners.add(listener);
  return () => banterListeners.delete(listener);
}

export function getBanterSoundEnabled(): boolean {
  return readBoolPref(BANTER_SOUND_STORAGE_KEY, true);
}

export function setBanterSoundEnabled(enabled: boolean): void {
  writeBoolPref(BANTER_SOUND_STORAGE_KEY, enabled, soundListeners);
}

export function subscribeBanterSound(listener: () => void): () => void {
  soundListeners.add(listener);
  return () => soundListeners.delete(listener);
}

function hashKey(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

function lastMemeId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(LAST_MEME_KEY);
  } catch {
    return null;
  }
}

const LAST_MEME_KEY = "smashtrack.lastMeme";
const MEME_BY_KEY = "smashtrack.memeByKey";

/**
 * Picks a pick from the pool for a key (a match id) without ever showing the same meme two results in a row.
 * The first pick for a key is remembered for the tab's session, so re-rendering or reopening that match shows the
 * same meme instead of a new one each time.
 */
function choosePick(pool: BanterPick[], key: string): BanterPick {
  const fallback = pool[hashKey(key) % pool.length];
  if (typeof window === "undefined") return fallback;
  try {
    const assigned = JSON.parse(window.sessionStorage.getItem(MEME_BY_KEY) ?? "{}") as Record<string, string>;
    const existing = assigned[key] ? pool.find((entry) => entry.meme.id === assigned[key]) : undefined;
    if (existing) return existing;
    const last = window.localStorage.getItem(LAST_MEME_KEY);
    const candidates = pool.filter((entry) => entry.meme.id !== last);
    const chosen = (candidates.length > 0 ? candidates : pool)[hashKey(key) % (candidates.length > 0 ? candidates.length : pool.length)];
    assigned[key] = chosen.meme.id;
    window.sessionStorage.setItem(MEME_BY_KEY, JSON.stringify(assigned));
    window.localStorage.setItem(LAST_MEME_KEY, chosen.meme.id);
    return chosen;
  } catch {
    return fallback;
  }
}

export function pickMatchBanter({
  matchId,
  winnerNames,
  loserNames,
  gamesWon,
  gamesLost,
  hasScores,
}: {
  matchId: string;
  winnerNames: string;
  loserNames: string;
  gamesWon: number;
  gamesLost: number;
  hasScores: boolean;
}): BanterPick {
  const seed = hashKey(matchId);
  const isSweep = hasScores && gamesWon >= 2 && gamesLost === 0;
  const isNailBiter = hasScores && gamesWon > 0 && gamesLost > 0 && gamesWon - gamesLost === 1;
  const isDecember = new Date().getMonth() === 11;

  if (isSweep) {
    if (isDecember && seed % 7 === 0 && lastMemeId() !== "merry-christmas") {
      return choosePick([{
        meme: MEME_ASSETS["merry-christmas"],
        headline: `${winnerNames} — ${gamesWon}–0 sweep`,
        subline: "Merry, adesht dina merrythiyo — Merry Christmas!",
        tone: "win",
     }], matchId);
    }
    const sweepPool: BanterPick[] = [
      {
        meme: MEME_ASSETS["cheap-ansbitthu"],
        headline: `${loserNames} got swept ${gamesWon}–0`,
        subline: "Nanige eshtu cheap ansbitthu andre… thoo nimma!",
        tone: "loss",
      },
      {
        meme: MEME_ASSETS["ninja-dasori"],
        headline: `${winnerNames} — ${gamesWon}–0 clean sweep`,
        subline: "Ninamman ding ding — thika muchkond nodi!",
        tone: "win",
      },
      {
        meme: MEME_ASSETS["meri-adhest"],
        headline: `${winnerNames} — ${gamesWon}–0 dominance`,
        subline: "Thoo ninamman, 2–0 ge hogbittralla!",
        tone: "win",
      },
      {
        meme: MEME_ASSETS["thika-thika"],
        headline: `${loserNames} · ${gamesLost}–${gamesWon} kachada aata`,
        subline: "Thika thika! Ondu set kooda gedlilla!",
        tone: "loss",
      },
    ];
    return choosePick(sweepPool, matchId);
  }

  if (isNailBiter) {
    if (isDecember && seed % 7 === 0 && lastMemeId() !== "merry-christmas") {
      return choosePick([{
        meme: MEME_ASSETS["merry-christmas"],
        headline: `${winnerNames} won ${gamesWon}–${gamesLost}`,
        subline: "Merry, adesht dina merrythiyo — Merry Christmas!",
        tone: "win",
     }], matchId);
    }
    const nailBiterPool: BanterPick[] = [
      {
        meme: MEME_ASSETS.ninamen,
        headline: `${winnerNames} survived ${gamesWon}–${gamesLost}`,
        subline: "Thika tight aagittu, aadre geddru — NINAMEN!",
        tone: "win",
      },
      {
        meme: MEME_ASSETS["ninja-dasori"],
        headline: `${winnerNames} clutched ${gamesWon}–${gamesLost}`,
        subline: "Ninamman ding ding — last set alli kittakbittru!",
        tone: "win",
      },
      {
        meme: MEME_ASSETS["cheap-ansbitthu"],
        headline: `${loserNames} choked ${gamesWon}–${gamesLost}`,
        subline: "Enri, 2–1 alli sothbittra? Thoo nimma!",
        tone: "loss",
      },
      {
        meme: MEME_ASSETS["en-helana-swamy"],
        headline: `${winnerNames} edged ${gamesWon}–${gamesLost}`,
        subline: "En helana Swamy inta gaandugalige?",
        tone: "win",
      },
    ];
    return choosePick(nailBiterPool, matchId);
  }

  if (isDecember && seed % 7 === 0 && lastMemeId() !== "merry-christmas") {
    return choosePick([{
      meme: MEME_ASSETS["merry-christmas"],
      headline: `${winnerNames} take the win`,
      subline: "Merry, adesht dina merrythiyo — Merry Christmas!",
      tone: "win",
   }], matchId);
  }

  const pool: BanterPick[] = [
    {
      meme: MEME_ASSETS["ninja-dasori"],
      headline: `${winnerNames} sealed it`,
      subline: "Ninamman ding ding — Ninja Dasori!",
      tone: "win",
    },
    {
      meme: MEME_ASSETS["cheap-ansbitthu"],
      headline: `${loserNames} took the L`,
      subline: "Nanige eshtu cheap ansbitthu andre… thoo nimma!",
      tone: "loss",
    },
    {
      meme: MEME_ASSETS["meri-adhest"],
      headline: `${winnerNames} on top`,
      subline: "Thika uriyutte bidi — Meri adhest merithiya meri!",
      tone: "win",
    },
    {
      meme: MEME_ASSETS["thika-thika"],
      headline: `${loserNames} — kachada aata`,
      subline: "Thika thika! Next match-alli nodona.",
      tone: "loss",
    },
  ];

  return choosePick(pool, matchId);
}

export function pickLeaderboardBanter({
  kind,
  name,
  streak,
}: {
  kind: "throne" | "win-streak" | "loss-streak" | "rivalry";
  name: string;
  streak?: number;
}): BanterPick {
  if (kind === "loss-streak") {
    return {
      meme: MEME_ASSETS["swami-dasananda"],
      headline: `${name} (${streak ?? 2}L streak)`,
      subline: "Eddelo Ninamman, guri mutto vargu nilbeda…",
      tone: "loss",
    };
  }
  if (kind === "rivalry") {
    return {
      meme: MEME_ASSETS["darshan-stare"],
      headline: "Rivalry watch",
      subline: "Full lock-in mode.",
      tone: "hype",
    };
  }
  return {
    meme: MEME_ASSETS["meri-adhest"],
    headline: `${name} on the throne`,
    subline: "Meri adhest merithiya meri.",
    tone: "win",
  };
}

export function pickSettlementBanter(openCount: number): BanterPick {
  if (openCount >= 3) {
    return {
      meme: MEME_ASSETS["en-helana-swamy"],
      headline: `${openCount} dues still pending`,
      subline: "En helana Swamy inta gaandugalige? Bega settle maadi!",
      tone: "nudge",
    };
  }
  return {
    meme: MEME_ASSETS.ninamen,
    headline: "Dabba kelsa beda, UPI maadi!",
    subline: "NINAMEN — tap Pay when money lands.",
    tone: "nudge",
  };
}

export function pickToastBanter(matchId: string, isSweep = false): string {
  const sweepLines = [
    "Thoo ninamman, clean sweep!",
    "Thika muchkond nodi — 2–0!",
    "Kachada opposition!",
  ];
  const winLines = [
    "Ninamman ding ding!",
    "Thika uriyutte bidi!",
    "Full mass guru!",
    "Kathe mugitu!",
    "Violence likes them!",
  ];
  const pool = isSweep ? sweepLines : winLines;
  return pool[hashKey(matchId) % pool.length];
}

export function pickStreakCallBanter(kind: "win" | "loss", name: string, streak: number): string {
  if (kind === "win") {
    const lines = [
      `${name} has won ${streak} in a row — Yaaru nillistare ee gaanduna?`,
      `${name} (${streak}W) — Thika uriyutte ellelloo!`,
      `${name} (${streak}W) — Nanu Naane, Yavaglu Naane!`,
    ];
    return lines[streak % lines.length];
  }
  const lines = [
    `${name} has lost ${streak} in a row — Shata aata, eddelo ninamman!`,
    `${name} (${streak}L) — Yenu maga, thumba thika uri aagthideya?`,
    `${name} has lost ${streak} in a row — Ondu paisa use illa ivattu!`,
  ];
  return lines[streak % lines.length];
}

export function pickRaceBanter(challengerName: string, leadPoints: number | null, winsToLevel: number): string {
  if (leadPoints !== null && leadPoints < 1) {
    return `Level with ${challengerName} — Next match-e climax!`;
  }
  if (winsToLevel > 0) {
    return `Leads ${challengerName} by ${Math.round(leadPoints ?? 0)} pts — ${challengerName} needs ${winsToLevel} more ${winsToLevel === 1 ? "win" : "wins"} (swalpa adjust maadi!).`;
  }
  return `Leads ${challengerName} by ${Math.round(leadPoints ?? 0)} pts — Ondu result saaku, kathe change!`;
}

export function pickMvpBanter(name: string, isShared: boolean): BanterPick {
  return {
    meme: MEME_ASSETS[isShared ? "ninamen" : "meri-adhest"],
    headline: isShared ? `${name}: joint session bosses` : `${name} — Session Boss 👑`,
    subline: isShared ? "Ninamen! Eradu singa, ondu throne." : "Meri adhest merithiya meri!",
    tone: "win",
  };
}

let preloaded = false;

/**
 * Warms the browser cache for every meme once the app is idle, so a meme is already on the phone when a result
 * needs it: no spinner, no half-drawn image, and nothing skipped on a slow court-side connection.
 */
export function preloadMemes(): void {
  if (typeof window === "undefined" || preloaded) return;
  preloaded = true;
  const run = () => {
    for (const meme of Object.values(MEME_ASSETS)) {
      if (meme.kind === "image") {
        const image = new Image();
        image.decoding = "async";
        image.src = meme.src;
      } else {
        const poster = new Image();
        poster.src = meme.poster ?? "";
        // A plain fetch fills the HTTP cache with the clip so playback starts instantly later.
        void fetch(meme.src, { cache: "force-cache" }).catch(() => {});
      }
    }
  };
  const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void }).requestIdleCallback;
  if (idle) idle(run, { timeout: 4000 });
  else window.setTimeout(run, 1500);
}
