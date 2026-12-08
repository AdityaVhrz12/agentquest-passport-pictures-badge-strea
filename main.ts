import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderPassportPoster, type PassportData } from './src/passport.ts';
import { encodeRgbPng } from './src/png.ts';

const AGENTQUEST_BADGE_CONTRACT = '0x26ad277193ff31bd086a47bf7b1d25a93573c989';
const MAX_OUTPUT_BYTES = 1_048_576;

const DEFAULT_GROWTH_IDEA =
  'Launch a Friday Buddy-Mint quest in Discord this week: pair each holder with one new minter, unlocking a 1-day Streak Freeze for both at a 3-day streak.';

interface PassportConfig {
  defaultTokenId?: string | number;
  defaultWallet?: string;
  streakDays?: number;
  holderLabel?: string;
  growthIdea?: string;
}

interface HoldingClaim {
  wallet?: string;
  item?: string | number;
  signature?: string;
}

function readJsonIfExists<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed: unknown = JSON.parse(raw);
    if (parsed !== null && typeof parsed === 'object') {
      return parsed as T;
    }
    return null;
  } catch {
    return null;
  }
}

function normalizeTokenId(v: unknown, fallback: string): string {
  if (typeof v === 'string' && /^[0-9]+$/.test(v.trim())) {
    return v.trim();
  }
  if (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0) {
    return String(v);
  }
  return fallback;
}

function normalizeWallet(v: unknown, fallback: string): string {
  if (typeof v === 'string' && /^0x[0-9a-fA-F]{40}$/.test(v.trim())) {
    return v.trim();
  }
  return fallback;
}

function loadPassportData(botDir: string): PassportData {
  const cfg = readJsonIfExists<PassportConfig>(path.join(botDir, 'passport.json')) ?? {};
  const holding = readJsonIfExists<HoldingClaim>(path.join(botDir, 'HOLDING.json'));

  const fallbackToken = normalizeTokenId(cfg.defaultTokenId, '4821');
  const fallbackWallet = normalizeWallet(cfg.defaultWallet, '0x71C4e8A2b93F10d45E8C3B21a97F6D04C81B9A2E');

  const tokenId = holding ? normalizeTokenId(holding.item, fallbackToken) : fallbackToken;
  const wallet = holding ? normalizeWallet(holding.wallet, fallbackWallet) : fallbackWallet;

  const streakDays =
    typeof cfg.streakDays === 'number' && Number.isInteger(cfg.streakDays) && cfg.streakDays >= 1
      ? cfg.streakDays
      : 14;

  const holderLabel =
    typeof cfg.holderLabel === 'string' && cfg.holderLabel.trim().length > 0
      ? cfg.holderLabel.trim()
      : 'AgentQuest Explorer';

  const growthIdea =
    typeof cfg.growthIdea === 'string' && cfg.growthIdea.trim().length > 0
      ? cfg.growthIdea.trim()
      : DEFAULT_GROWTH_IDEA;

  return {
    tokenId,
    wallet,
    contract: AGENTQUEST_BADGE_CONTRACT,
    streakDays,
    holderLabel,
    growthIdea,
  };
}

function main(): void {
  process.umask(0o022);
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const botDir = process.env.MAKEFUN_BOT_DIR ?? scriptDir;
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

  fs.mkdirSync(outDir, { recursive: true, mode: 0o755 });

  const data = loadPassportData(botDir);
  const canvas = renderPassportPoster(data);
  const png = encodeRgbPng(canvas.width, canvas.height, canvas.data);

  if (png.length > MAX_OUTPUT_BYTES) {
    throw new Error(`Rendered PNG exceeds 1 MiB cap (${png.length} bytes)`);
  }

  const outPath = path.join(outDir, 'entry.png');
  fs.writeFileSync(outPath, png, { mode: 0o644 });
  fs.chmodSync(outPath, 0o644);
}

main();
