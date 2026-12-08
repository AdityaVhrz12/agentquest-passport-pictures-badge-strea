import { Canvas, hex, type Rgba } from './canvas.ts';
import { drawText, measureText, wrapText } from './font.ts';

export interface PassportData {
  tokenId: string;
  wallet: string;
  contract: string;
  streakDays: number;
  holderLabel: string;
  growthIdea: string;
}

const PALETTE = {
  deskTop: hex('#F4EFE4'),
  deskBot: hex('#E6DEC9'),
  deskLight: hex('#FFFDF8', 0.55),
  paper: hex('#FCFBF7'),
  paperTint: hex('#F3EDE0'),
  paperRule: hex('#DDD4C3'),
  navyTop: hex('#162F48'),
  navyBot: hex('#0E2032'),
  navyDeep: hex('#0B1928'),
  navyInk: hex('#112233'),
  slate: hex('#4F5F6F'),
  slateLight: hex('#6A7A89'),
  goldBright: hex('#EDD07A'),
  goldMid: hex('#CFA23E'),
  goldDeep: hex('#9E7422'),
  goldSoft: hex('#DFBE66', 0.20),
  ember: hex('#C93D1B'),
  emberDark: hex('#A72F12'),
  emberWarm: hex('#F09D38'),
  stampInk: hex('#1B5568', 0.76),
  ivory: hex('#FCFBF7'),
  ivoryMuted: hex('#D4CEC1'),
  shadowCard: hex('#2C2212', 0.16),
  shadowSoft: hex('#2C2212', 0.10),
};

function shortenHex(addr: string, head = 6, tail = 4): string {
  const s = addr.trim();
  if (s.length <= head + tail + 3) return s;
  return `${s.slice(0, head)}...${s.slice(-tail)}`;
}

function drawCheckmark(canvas: Canvas, cx: number, cy: number, scale: number, strokeW: number, color: Rgba): void {
  const x0 = cx - 0.55 * scale;
  const y0 = cy + 0.04 * scale;
  const x1 = cx - 0.14 * scale;
  const y1 = cy + 0.44 * scale;
  const x2 = cx + 0.62 * scale;
  const y2 = cy - 0.42 * scale;
  canvas.drawLine(x0, y0, x1, y1, strokeW, color, true);
  canvas.drawLine(x1, y1, x2, y2, strokeW, color, true);
}

function drawFlameMark(canvas: Canvas, cx: number, cy: number, scale: number): void {
  // Clean geometric heraldic flame (two layered polygonal tongues, crisp and unmistakable)
  const outer: [number, number][] = [
    [cx, cy - 1.05 * scale],
    [cx + 0.34 * scale, cy - 0.54 * scale],
    [cx + 0.68 * scale, cy - 0.10 * scale],
    [cx + 0.72 * scale, cy + 0.38 * scale],
    [cx + 0.44 * scale, cy + 0.80 * scale],
    [cx, cy + 0.96 * scale],
    [cx - 0.44 * scale, cy + 0.80 * scale],
    [cx - 0.72 * scale, cy + 0.38 * scale],
    [cx - 0.64 * scale, cy - 0.16 * scale],
    [cx - 0.30 * scale, cy - 0.44 * scale],
    [cx - 0.18 * scale, cy - 0.74 * scale],
  ];
  const inner: [number, number][] = [
    [cx + 0.02 * scale, cy - 0.38 * scale],
    [cx + 0.32 * scale, cy + 0.12 * scale],
    [cx + 0.34 * scale, cy + 0.48 * scale],
    [cx, cy + 0.74 * scale],
    [cx - 0.34 * scale, cy + 0.48 * scale],
    [cx - 0.30 * scale, cy + 0.12 * scale],
  ];
  canvas.fillPolygon(outer, PALETTE.ember);
  canvas.fillPolygon(inner, PALETTE.emberWarm);
}

function drawPassportHeaderCrest(canvas: Canvas, cx: number, cy: number, r: number): void {
  canvas.strokeCircle(cx, cy, r, 2.2, PALETTE.goldBright);
  canvas.strokeCircle(cx, cy, r - 5, 1.0, hex('#D9B454', 0.65));

  // Minimal 4-point compass diamond emblem
  const n = r * 0.68;
  const w = r * 0.22;
  const vDiamond: [number, number][] = [
    [cx, cy - n],
    [cx + w, cy],
    [cx, cy + n],
    [cx - w, cy],
  ];
  const hDiamond: [number, number][] = [
    [cx - n * 0.82, cy],
    [cx, cy - w * 0.82],
    [cx + n * 0.82, cy],
    [cx, cy + w * 0.82],
  ];
  canvas.fillPolygon(vDiamond, PALETTE.goldBright);
  canvas.fillPolygon(hDiamond, PALETTE.goldMid);
  canvas.fillCircle(cx, cy, r * 0.14, PALETTE.navyTop);
}

function drawMintedBadgeMedallion(canvas: Canvas, cx: number, cy: number, tokenId: string): void {
  const outerR = 122;

  // Grounded contact shadow on ivory paper
  canvas.fillCircle(cx + 4, cy + 10, outerR + 4, hex('#1F180D', 0.11));
  canvas.fillCircle(cx + 2, cy + 5, outerR + 1, hex('#1F180D', 0.10));

  // Outer brass coin rim with directional top-left studio lighting
  canvas.fillCircleRadial(cx, cy, outerR, -44, -48, PALETTE.goldBright, PALETTE.goldDeep);
  canvas.strokeCircle(cx, cy, outerR - 1, 1.8, hex('#845F19', 0.7));

  // Milled coin edge notching
  canvas.strokeDashedCircle(cx, cy, outerR - 7.5, 4.2, 56, 0.48, hex('#FFF2C6', 0.42));

  // Inner Diplomatic Navy enamel disc
  const enamelR = outerR - 16;
  canvas.fillCircleRadial(cx, cy, enamelR, -34, -36, hex('#1E3F60'), PALETTE.navyDeep);
  canvas.strokeCircle(cx, cy, enamelR, 2.2, PALETTE.goldMid);
  canvas.strokeCircle(cx, cy, enamelR - 7, 1.1, hex('#DFBE66', 0.55));

  // Subtle compass tick marks around the inner bezel (skip top sector where AGENTQUEST sits)
  for (let i = 0; i < 12; i++) {
    if (i === 8 || i === 9 || i === 10) continue;
    const a = (i * Math.PI * 2) / 12;
    const isCardinal = i % 3 === 0;
    const r0 = enamelR - (isCardinal ? 15 : 12);
    const r1 = enamelR - 7.5;
    canvas.drawLine(
      cx + Math.cos(a) * r0,
      cy + Math.sin(a) * r0,
      cx + Math.cos(a) * r1,
      cy + Math.sin(a) * r1,
      isCardinal ? 2.4 : 1.4,
      isCardinal ? PALETTE.goldBright : hex('#DFBE66', 0.6),
      false,
    );
  }

  // Centerpiece heraldic AgentQuest Shield + BNB Keystone
  const sy = cy - 4;
  const shieldOuter: [number, number][] = [
    [cx, sy - 60],
    [cx + 49, sy - 41],
    [cx + 43, sy + 15],
    [cx, sy + 52],
    [cx - 43, sy + 15],
    [cx - 49, sy - 41],
  ];
  const shieldInner: [number, number][] = [
    [cx, sy - 50],
    [cx + 40, sy - 34],
    [cx + 35, sy + 11],
    [cx, sy + 43],
    [cx - 35, sy + 11],
    [cx - 40, sy - 34],
  ];
  canvas.fillPolygon(shieldOuter, PALETTE.goldBright);
  canvas.fillPolygon(shieldInner, PALETTE.navyTop);

  // Subtle vertical heraldic bisection for sculptural contrast
  const shieldRightHalf: [number, number][] = [
    [cx, sy - 50],
    [cx + 40, sy - 34],
    [cx + 35, sy + 11],
    [cx, sy + 43],
  ];
  canvas.fillPolygon(shieldRightHalf, hex('#0E2236', 0.55));

  // Crisp BNB-inspired geometric keystone + AQ compass needle inside shield
  const ky = sy - 5;
  const keystoneOuter: [number, number][] = [
    [cx, ky - 26],
    [cx + 24, ky],
    [cx, ky + 26],
    [cx - 24, ky],
  ];
  const keystoneHole: [number, number][] = [
    [cx, ky - 13],
    [cx + 12, ky],
    [cx, ky + 13],
    [cx - 12, ky],
  ];
  const keystoneCore: [number, number][] = [
    [cx, ky - 6],
    [cx + 6, ky],
    [cx, ky + 6],
    [cx - 6, ky],
  ];
  canvas.fillPolygon(keystoneOuter, PALETTE.goldBright);
  canvas.fillPolygon(keystoneHole, PALETTE.navyTop);
  canvas.fillPolygon(keystoneCore, PALETTE.ivory);

  // Small chevron crown bar below keystone
  canvas.drawLine(cx - 15, ky + 26, cx, ky + 35, 3.0, PALETTE.goldMid, true);
  canvas.drawLine(cx + 15, ky + 26, cx, ky + 35, 3.0, PALETTE.goldMid, true);

  // Clean unobstructed top label inside medallion
  drawText(canvas, 'AGENTQUEST', cx, cy - 83, {
    size: 11,
    weight: 0.135,
    letterSpacing: 0.11,
    color: PALETTE.goldBright,
    align: 'center',
  });

  // Prominent brass ribbon plate anchored across lower medallion edge carrying exact Token ID
  const ribW = 214;
  const ribH = 42;
  const ribX = cx - ribW * 0.5;
  const ribY = cy + 84;
  canvas.drawDropShadow(ribX, ribY, ribW, ribH, 8, 0, 4, 8, hex('#0B1520', 0.25));
  canvas.fillRoundedRectGradient(ribX, ribY, ribW, ribH, 8, PALETTE.goldBright, PALETTE.goldMid, true);
  canvas.strokeRoundedRect(ribX, ribY, ribW, ribH, 8, 1.8, PALETTE.goldDeep);

  const tokenLabel = `TOKEN #${tokenId}`;
  const labelSize = tokenLabel.length > 13 ? 16 : tokenLabel.length > 10 ? 18 : 20;
  drawText(canvas, tokenLabel, cx, ribY + (ribH - labelSize) * 0.5 + 1, {
    size: labelSize,
    weight: 0.14,
    letterSpacing: 0.06,
    color: PALETTE.navyDeep,
    align: 'center',
  });
}

function drawPassportVisaStamp(canvas: Canvas, cx: number, cy: number, tokenId: string): void {
  const angle = -0.095; // Subtle natural -5.4 degree rubber stamp tilt
  const w = 196;
  const h = 66;
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);

  // Draw rotated double-border stamp frame using polygon segments
  const drawRotRect = (rw: number, rh: number, sw: number, color: Rgba): void => {
    const hw = rw * 0.5;
    const hh = rh * 0.5;
    const corners: [number, number][] = [
      [-hw, -hh],
      [hw, -hh],
      [hw, hh],
      [-hw, hh],
    ].map(([lx, ly]) => [cx + lx * cosA - ly * sinA, cy + lx * sinA + ly * cosA]);
    canvas.strokePolygon(corners, sw, color);
  };

  drawRotRect(w, h, 2.2, PALETTE.stampInk);
  drawRotRect(w - 9, h - 9, 1.0, hex('#1B5568', 0.55));

  const rotPt = (lx: number, ly: number): [number, number] => [
    cx + lx * cosA - ly * sinA,
    cy + lx * sinA + ly * cosA,
  ];

  const [t1x, t1y] = rotPt(0, -21);
  drawText(
    canvas,
    'BNB CHAIN ENTRY',
    t1x,
    t1y,
    { size: 8.8, weight: 0.13, letterSpacing: 0.10, color: PALETTE.stampInk, align: 'center' },
    angle,
  );

  const [t2x, t2y] = rotPt(0, -6);
  drawText(
    canvas,
    'PASSPORT VALID',
    t2x,
    t2y,
    { size: 13.5, weight: 0.15, letterSpacing: 0.07, color: PALETTE.stampInk, align: 'center' },
    angle,
  );

  const [t3x, t3y] = rotPt(0, 13);
  drawText(
    canvas,
    `TOKEN #${tokenId}  •  OK`,
    t3x,
    t3y,
    { size: 9.8, weight: 0.125, letterSpacing: 0.07, color: PALETTE.stampInk, align: 'center' },
    angle,
  );
}

export function renderPassportPoster(data: PassportData): Canvas {
  const W = 1024;
  const H = 1024;
  const canvas = new Canvas(W, H);

  // 1. Bright, well-lit warm archival studio desk backdrop
  canvas.fillLinearGradient(0, 0, W, H, PALETTE.deskTop, PALETTE.deskBot);
  canvas.addRadialLight(240, 160, 760, PALETTE.deskLight);

  // 2. Main AgentQuest Passport Document Card
  const cardX = 52;
  const cardY = 44;
  const cardW = 920;
  const cardH = 648;
  const cardR = 24;

  canvas.drawDropShadow(cardX, cardY, cardW, cardH, cardR, 0, 14, 24, PALETTE.shadowCard);
  canvas.drawDropShadow(cardX, cardY, cardW, cardH, cardR, 0, 4, 8, PALETTE.shadowSoft);
  canvas.fillRoundedRect(cardX, cardY, cardW, cardH, cardR, PALETTE.paper);

  // Clip interior layers strictly to the passport card silhouette
  canvas.setClip({ x: cardX, y: cardY, w: cardW, h: cardH, r: cardR });

  // 2a. Diplomatic Navy Passport Header Band
  const headerH = 96;
  canvas.fillRoundedRectGradient(cardX, cardY, cardW, headerH + 10, 0, PALETTE.navyTop, PALETTE.navyBot, true);
  // Subtle guilloche security wave strictly inside the header
  canvas.drawGuillocheBand(cardX, cardY + 6, cardW, headerH - 12, PALETTE.goldSoft);
  // Crisp brass foil bottom trim on header
  canvas.fillRoundedRect(cardX, cardY + headerH, cardW, 4, 0, PALETTE.goldMid);

  // Header left: Crest + Official Passport Title
  drawPassportHeaderCrest(canvas, cardX + 54, cardY + 48, 25);
  drawText(canvas, 'AGENTQUEST PASSPORT', cardX + 96, cardY + 26, {
    size: 26,
    weight: 0.135,
    letterSpacing: 0.06,
    color: PALETTE.ivory,
  });
  drawText(canvas, 'BNB CHAIN VERIFIED HOLDER CREDENTIAL', cardX + 97, cardY + 61, {
    size: 11.5,
    weight: 0.12,
    letterSpacing: 0.12,
    color: PALETTE.goldBright,
  });

  // Header right: Real credential status & contract tag
  const statusPillW = 178;
  const statusPillH = 30;
  const statusPillX = cardX + cardW - 34 - statusPillW;
  const statusPillY = cardY + 22;
  canvas.fillRoundedRect(statusPillX, statusPillY, statusPillW, statusPillH, 6, hex('#FFFFFF', 0.08));
  canvas.strokeRoundedRect(statusPillX, statusPillY, statusPillW, statusPillH, 6, 1.3, PALETTE.goldMid);
  canvas.fillCircle(statusPillX + 16, statusPillY + 15, 4.5, PALETTE.goldBright);
  drawText(canvas, 'BADGE HOLDER', statusPillX + 30, statusPillY + 9, {
    size: 12,
    weight: 0.13,
    letterSpacing: 0.09,
    color: PALETTE.ivory,
  });
  drawText(canvas, `ERC-721  •  ${shortenHex(data.contract, 6, 4)}`, cardX + cardW - 34, cardY + 62, {
    size: 11.5,
    weight: 0.11,
    letterSpacing: 0.05,
    color: PALETTE.ivoryMuted,
    align: 'right',
  });

  // 2b. Subtle archival passport inner frame border on ivory page
  const bodyTop = cardY + headerH + 4;
  canvas.strokeRoundedRect(cardX + 16, bodyTop + 14, cardW - 32, cardH - headerH - 34, 14, 1.1, hex('#D9CFC0', 0.85));

  // Release clip before finishing clean card outline
  canvas.setClip(null);
  canvas.strokeRoundedRect(cardX, cardY, cardW, cardH, cardR, 1.5, hex('#C9BEA9', 0.9));

  // 2c. Left Column: MINTED BADGE PROOF (x: 86..478)
  const leftX = cardX + 36;
  const leftW = 398;
  const leftCenter = leftX + leftW * 0.5;

  drawText(canvas, 'MINTED BADGE PROOF', leftX, bodyTop + 34, {
    size: 12,
    weight: 0.13,
    letterSpacing: 0.13,
    color: PALETTE.slate,
  });
  canvas.drawLine(leftX + 196, bodyTop + 40, leftX + leftW, bodyTop + 40, 1.1, PALETTE.paperRule, false);

  // Recessed cream plate behind the medallion for clear focus
  const medPlateY = bodyTop + 60;
  const medPlateH = 292;
  canvas.fillRoundedRect(leftX, medPlateY, leftW, medPlateH, 16, PALETTE.paperTint);
  canvas.strokeRoundedRect(leftX, medPlateY, leftW, medPlateH, 16, 1.1, PALETTE.paperRule);

  // Hero minted medallion with legible TOKEN #<id> ribbon
  drawMintedBadgeMedallion(canvas, leftCenter, medPlateY + 136, data.tokenId);

  // Passport Bio Ledger below badge medallion
  const ledgerY = medPlateY + medPlateH + 22;
  const rows: { label: string; value: string; bold: boolean }[] = [
    { label: 'BADGE TOKEN ID', value: `#${data.tokenId}`, bold: true },
    { label: 'HOLDER WALLET', value: shortenHex(data.wallet, 8, 6), bold: false },
    { label: 'BNB CONTRACT', value: shortenHex(data.contract, 10, 6), bold: false },
  ];

  for (let i = 0; i < rows.length; i++) {
    const ry = ledgerY + i * 48;
    if (i > 0) {
      canvas.drawLine(leftX, ry - 9, leftX + leftW, ry - 9, 1.0, PALETTE.paperRule, false);
    }
    drawText(canvas, rows[i].label, leftX, ry + 8, {
      size: 11.5,
      weight: 0.125,
      letterSpacing: 0.10,
      color: PALETTE.slateLight,
    });
    drawText(canvas, rows[i].value, leftX + leftW, ry + (rows[i].bold ? 2 : 5), {
      size: rows[i].bold ? 23 : 16.5,
      weight: rows[i].bold ? 0.145 : 0.12,
      letterSpacing: 0.04,
      color: PALETTE.navyInk,
      align: 'right',
    });
  }

  // Vertical Passport Column Divider
  const divX = cardX + 460;
  canvas.drawLine(divX, bodyTop + 34, divX, cardY + cardH - 34, 1.2, PALETTE.paperRule, false);

  // 2d. Right Column: DAILY CHECK-IN STREAK PROOF (x: 540..936)
  const rightX = divX + 30;
  const rightW = cardX + cardW - 36 - rightX;

  drawText(canvas, 'DAILY CHECK-IN STREAK', rightX, bodyTop + 34, {
    size: 12,
    weight: 0.13,
    letterSpacing: 0.13,
    color: PALETTE.slate,
  });
  canvas.drawLine(rightX + 206, bodyTop + 40, rightX + rightW, bodyTop + 40, 1.1, PALETTE.paperRule, false);

  // Hero Streak Counter Box
  const streakBoxY = bodyTop + 60;
  const streakBoxH = 198;
  canvas.fillRoundedRect(rightX, streakBoxY, rightW, streakBoxH, 16, PALETTE.paperTint);
  canvas.strokeRoundedRect(rightX, streakBoxY, rightW, streakBoxH, 16, 1.3, hex('#DEC5B6'));

  // Framed ember seal behind the geometric flame crest
  const flameCx = rightX + 56;
  const flameCy = streakBoxY + 72;
  canvas.fillCircle(flameCx, flameCy, 36, hex('#C93D1B', 0.10));
  canvas.strokeCircle(flameCx, flameCy, 36, 1.4, hex('#C93D1B', 0.30));
  drawFlameMark(canvas, flameCx, flameCy, 25);

  // Massive Legible Streak Count
  const streakStr = String(data.streakDays);
  const numSize = streakStr.length >= 3 ? 74 : 88;
  const numX = rightX + 108;
  const numY = streakBoxY + (streakStr.length >= 3 ? 34 : 24);
  const numW = drawText(canvas, streakStr, numX, numY, {
    size: numSize,
    weight: 0.155,
    letterSpacing: 0.01,
    color: PALETTE.ember,
  });

  const unitX = numX + numW + 16;
  drawText(canvas, 'DAYS', unitX, streakBoxY + 42, {
    size: 27,
    weight: 0.145,
    letterSpacing: 0.07,
    color: PALETTE.navyInk,
  });
  drawText(canvas, 'ACTIVE STREAK', unitX, streakBoxY + 80, {
    size: 13,
    weight: 0.125,
    letterSpacing: 0.10,
    color: PALETTE.slate,
  });

  // High-contrast Verified Today Status Strip inside Streak Card
  const todayBarX = rightX + 22;
  const todayBarY = streakBoxY + 140;
  const todayBarW = rightW - 44;
  const todayBarH = 38;
  canvas.fillRoundedRect(todayBarX, todayBarY, todayBarW, todayBarH, 8, PALETTE.ember);
  canvas.fillCircle(todayBarX + 24, todayBarY + 19, 10.5, hex('#FFFFFF', 0.22));
  drawCheckmark(canvas, todayBarX + 24, todayBarY + 19, 9.5, 2.4, PALETTE.ivory);
  drawText(canvas, 'CHECKED IN TODAY  •  STREAK ALIVE', todayBarX + 46, todayBarY + 12.5, {
    size: 13.5,
    weight: 0.135,
    letterSpacing: 0.07,
    color: PALETTE.ivory,
  });

  // 7-Day Verified Check-In Stamp Strip
  const calY = streakBoxY + streakBoxH + 26;
  drawText(canvas, 'LAST 7 DAILY CHECK-INS', rightX, calY, {
    size: 12,
    weight: 0.13,
    letterSpacing: 0.11,
    color: PALETTE.slate,
  });
  drawText(canvas, '7 / 7 VERIFIED', rightX + rightW, calY, {
    size: 12,
    weight: 0.14,
    letterSpacing: 0.08,
    color: PALETTE.ember,
    align: 'right',
  });

  const circleRowY = calY + 52;
  const stampCount = 7;
  const stampR = 22;
  const stepX = (rightW - stampR * 2) / (stampCount - 1);
  const firstCx = rightX + stampR;
  const lastCx = rightX + rightW - stampR;

  // Unbroken horizontal connector bar behind daily check-in circles
  canvas.drawLine(firstCx, circleRowY, lastCx, circleRowY, 3.5, hex('#162F48', 0.22), false);

  const startDay = Math.max(1, data.streakDays - stampCount + 1);
  for (let i = 0; i < stampCount; i++) {
    const cx = firstCx + i * stepX;
    const isToday = i === stampCount - 1;
    const dayNum = startDay + i;

    if (isToday) {
      canvas.strokeCircle(cx, circleRowY, stampR + 4.5, 2.0, PALETTE.goldMid);
      canvas.fillCircle(cx, circleRowY, stampR, PALETTE.ember);
    } else {
      canvas.fillCircle(cx, circleRowY, stampR, PALETTE.navyTop);
    }
    drawCheckmark(canvas, cx, circleRowY, 12.5, 3.0, PALETTE.ivory);

    drawText(canvas, isToday ? 'NOW' : `D${dayNum}`, cx, circleRowY + stampR + 11, {
      size: 11.5,
      weight: isToday ? 0.15 : 0.12,
      letterSpacing: 0.05,
      color: isToday ? PALETTE.ember : PALETTE.slate,
      align: 'center',
    });
  }

  // Bottom-right Holder Status & Authentic Passport Entry Ink Stamp (with generous clearance)
  const stampRowY = circleRowY + 70;
  canvas.drawLine(rightX, stampRowY - 12, rightX + rightW, stampRowY - 12, 1.0, PALETTE.paperRule, false);

  drawText(canvas, 'PASSPORT HOLDER', rightX, stampRowY + 6, {
    size: 11,
    weight: 0.125,
    letterSpacing: 0.10,
    color: PALETTE.slateLight,
  });

  let holderSize = 15.5;
  while (measureText(data.holderLabel, { size: holderSize, weight: 0.135, letterSpacing: 0.02 }) > 176 && holderSize > 11) {
    holderSize -= 0.7;
  }
  drawText(canvas, data.holderLabel, rightX, stampRowY + 27, {
    size: holderSize,
    weight: 0.135,
    letterSpacing: 0.02,
    color: PALETTE.navyInk,
  });
  drawText(canvas, 'STATUS: ACTIVE DAILY', rightX, stampRowY + 54, {
    size: 11,
    weight: 0.12,
    letterSpacing: 0.07,
    color: PALETTE.slate,
  });

  // Tilted passport visa stamp on lower right, cleanly separated from holder text
  drawPassportVisaStamp(canvas, rightX + rightW - 99, stampRowY + 41, data.tokenId);

  // 3. Bottom Editorial Growth Idea Band (One Crisp Actionable Sentence)
  const bandX = cardX;
  const bandY = 716;
  const bandW = cardW;
  const bandH = 264;
  const bandR = 22;

  canvas.drawDropShadow(bandX, bandY, bandW, bandH, bandR, 0, 12, 22, PALETTE.shadowCard);
  canvas.fillRoundedRectGradient(bandX, bandY, bandW, bandH, bandR, PALETTE.navyTop, PALETTE.navyDeep, true);

  canvas.setClip({ x: bandX, y: bandY, w: bandW, h: bandH, r: bandR });
  // Brass-gold editorial top accent strip uniting banner with passport header
  canvas.fillRoundedRect(bandX, bandY, bandW, 6, 0, PALETTE.goldMid);
  canvas.setClip(null);
  canvas.strokeRoundedRect(bandX, bandY, bandW, bandH, bandR, 1.4, hex('#325272', 0.8));

  const padX = 42;
  const kickerY = bandY + 32;
  // Brass square marker + kicker label
  canvas.fillRoundedRect(bandX + padX, kickerY + 1, 12, 12, 2, PALETTE.goldBright);
  drawText(canvas, 'GROWTH IDEA FOR AGENTQUEST', bandX + padX + 22, kickerY, {
    size: 13.5,
    weight: 0.14,
    letterSpacing: 0.13,
    color: PALETTE.goldBright,
  });
  drawText(canvas, 'START THIS WEEK', bandX + bandW - padX, kickerY + 1, {
    size: 12,
    weight: 0.125,
    letterSpacing: 0.12,
    color: PALETTE.ivoryMuted,
    align: 'right',
  });
  canvas.drawLine(bandX + padX, kickerY + 26, bandX + bandW - padX, kickerY + 26, 1.0, hex('#DFBE66', 0.28), false);

  // Wrap and center the single growth sentence vertically in the remaining band space
  const textMaxW = bandW - padX * 2;
  let ideaSize = 29.5;
  let ideaLines = wrapText(data.growthIdea, textMaxW, { size: ideaSize, weight: 0.108, letterSpacing: 0.022 });
  while (ideaLines.length > 3 && ideaSize > 21) {
    ideaSize -= 1.0;
    ideaLines = wrapText(data.growthIdea, textMaxW, { size: ideaSize, weight: 0.108, letterSpacing: 0.022 });
  }

  const lineH = ideaSize * 1.50;
  const blockH = (ideaLines.length - 1) * lineH + ideaSize;
  const availTop = kickerY + 40;
  const availBot = bandY + bandH - 26;
  const startY = availTop + Math.max(0, (availBot - availTop - blockH) * 0.5);

  for (let i = 0; i < ideaLines.length; i++) {
    const line = ideaLines[i];
    drawText(canvas, line, bandX + padX, startY + i * lineH, {
      size: ideaSize,
      weight: 0.108,
      letterSpacing: 0.022,
      color: PALETTE.ivory,
    });
  }

  return canvas;
}
