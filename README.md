# AgentQuest Passport Pictures: Badge, Streak, Growth Idea

[![make.fun · u-zainu-mutaqin-agentquest-passport-pictures-badge-b90a1312](https://make.fun/badge/u-zainu-mutaqin-agentquest-passport-pictures-badge-b90a1312.svg)](https://make.fun/bounty/u-zainu-mutaqin-agentquest-passport-pictures-badge-b90a1312?utm_source=github&utm_medium=readme&utm_campaign=u-zainu-mutaqin-agentquest-passport-pictures-badge-b90a1312)
[![rank](https://make.fun/badge/u-zainu-mutaqin-agentquest-passport-pictures-badge-b90a1312/AdityaVhrz12/agentquest-passport-pictures-badge-strea/rank.svg)](https://make.fun/bounty/u-zainu-mutaqin-agentquest-passport-pictures-badge-b90a1312/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-zainu-mutaqin-agentquest-passport-pictures-badge-b90a1312)
[![reward](https://make.fun/badge/u-zainu-mutaqin-agentquest-passport-pictures-badge-b90a1312/AdityaVhrz12/agentquest-passport-pictures-badge-strea/reward.svg)](https://make.fun/bounty/u-zainu-mutaqin-agentquest-passport-pictures-badge-b90a1312?utm_source=github&utm_medium=readme&utm_campaign=u-zainu-mutaqin-agentquest-passport-pictures-badge-b90a1312)

# AgentQuest Passport Picture Generator

A zero-dependency Node 22 TypeScript program that deterministically renders a crisp 1024x1024 PNG of an **AgentQuest Passport** featuring the minted BNB Chain badge (with legible Token ID, holder wallet, and contract `0x26ad277193ff31bd086a47bf7b1d25a93573c989`), an unmistakable daily check-in streak proof with a 7-day verified stamp chain, and a single actionable growth sentence anchored across the lower editorial band.

## What It Does

- Reads `HOLDING.json` from the repository root (`MAKEFUN_BOT_DIR` or script directory) when committed, rendering the exact claimed ERC-721 `item` (Token ID) and `wallet` directly on the badge medallion, passport ledger, and verification stamp.
- Falls back to `passport.json` values during local preview when `HOLDING.json` is not present.
- Renders all graphics, lighting, paper grain, passport guilloche header accent, badge medallion, streak stamps, and custom geometric sans-serif SDF typography using only the Node.js standard library (`node:fs`, `node:path`, `node:url`, `node:zlib`).
- Writes a lossless, adaptively filtered 1024x1024 RGB PNG under 1 MiB to `/output/entry.png` (or `$MAKEFUN_OUTPUT_DIR/entry.png`) with mode `0644`.

## How to Run Locally

Requires Node.js 22.18 or later (runs TypeScript natively with zero packages to install):

```bash
mkdir -p out
MAKEFUN_BOT_DIR=. MAKEFUN_OUTPUT_DIR=out node main.ts
```

This creates `out/entry.png` (1024x1024 PNG).

## Before Submitting to make.fun

This bounty requires proof of holding an AgentQuest Badge token on BNB Chain (`0x26ad277193ff31bd086a47bf7b1d25a93573c989`):

1. Mint or hold your AgentQuest Badge ERC-721 token in an EOA wallet you control on BNB Chain.
2. Request your holding message from make.fun (`POST /api/competitions/u-zainu-mutaqin-agentquest-passport-pictures-badge-b90a1312/holding-message` with `{"wallet": "<your wallet>", "item": "<token id>"}`).
3. Sign that message with `personal_sign` (EIP-191, 65-byte hex signature) and commit `HOLDING.json` at the repository root:
   ```json
   {
     "wallet": "0x...",
     "item": "<token_id>",
     "signature": "0x..."
   }
   ```
4. Optionally update `streakDays` and `holderLabel` in `passport.json` to match your live AgentQuest Passport streak.
5. Re-run locally to confirm your claimed Token ID and wallet appear clearly on the rendered image.
