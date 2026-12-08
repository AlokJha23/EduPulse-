// Shared Per-School Branding Utilities: Accent RGB Conversion & Canvas Round Stamp Generator

export interface AccentPreset {
  id: string;
  label: string;
  hex: string;
}

export const BRANDING_ACCENT_PRESETS: AccentPreset[] = [
  { id: 'velvet_plum', label: 'Velvet Plum', hex: '#59213e' },
  { id: 'botanical_sage', label: 'Botanical Sage', hex: '#1a5745' },
  { id: 'royal_indigo', label: 'Royal Indigo', hex: '#22194D' },
  { id: 'midnight_navy', label: 'Midnight Navy', hex: '#1e3a8a' },
  { id: 'warm_terracotta', label: 'Heritage Bronze', hex: '#9a3412' },
  { id: 'slate_charcoal', label: 'Executive Slate', hex: '#1e293b' },
];

export function hexToRgbTuple(hex?: string, fallback: [number, number, number] = [89, 33, 62]): [number, number, number] {
  if (!hex || typeof hex !== 'string') return fallback;
  const cleaned = hex.trim().replace(/^#/, '');
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return fallback;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function drawCurvedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  centerY: number,
  radius: number,
  startAngle: number,
  stepAngle: number,
  clockwise: boolean
) {
  const chars = text.split('');
  const totalSpan = (chars.length - 1) * stepAngle;
  chars.forEach((ch, idx) => {
    const offset = -totalSpan / 2 + idx * stepAngle;
    const angle = clockwise ? startAngle + offset : startAngle - offset;
    ctx.save();
    ctx.translate(centerX + Math.cos(angle) * radius, centerY + Math.sin(angle) * radius);
    ctx.rotate(clockwise ? angle + Math.PI / 2 : angle - Math.PI / 2);
    ctx.fillText(ch, 0, 0);
    ctx.restore();
  });
}

export function generateOfficialRoundStampDataUrl(params: {
  schoolName: string;
  stampLabel?: string;
  schoolCode?: string;
  accentColor?: string;
}): string {
  if (typeof document === 'undefined') return '';
  const size = 280;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const cx = size / 2;
  const cy = size / 2;
  const color = params.accentColor && /^#[0-9a-fA-F]{3,6}$/.test(params.accentColor)
    ? params.accentColor
    : '#59213e';

  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Outer double ring
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 126, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, 118, 0, Math.PI * 2);
  ctx.stroke();

  // Inner circle
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(cx, cy, 78, 0, Math.PI * 2);
  ctx.stroke();

  // Arched Top School Name
  const upperName = (params.schoolName || 'ACADEMIQ SCHOOL').toUpperCase().slice(0, 26);
  ctx.font = 'bold 16px Helvetica, Arial, sans-serif';
  const topStep = Math.min(0.145, (Math.PI * 1.05) / Math.max(upperName.length, 6));
  drawCurvedText(ctx, upperName, cx, cy, 98, -Math.PI / 2, topStep, true);

  // Arched Bottom Label
  const bottomLabel = (params.stampLabel || 'OFFICIAL SEAL').toUpperCase().slice(0, 22);
  ctx.font = 'bold 14px Helvetica, Arial, sans-serif';
  const botStep = Math.min(0.14, (Math.PI * 0.85) / Math.max(bottomLabel.length, 6));
  drawCurvedText(ctx, bottomLabel, cx, cy, 99, Math.PI / 2, botStep, false);

  // Side stars
  ctx.font = 'bold 14px Helvetica, Arial, sans-serif';
  ctx.fillText('★', cx - 98, cy);
  ctx.fillText('★', cx + 98, cy);

  // Inner emblem banner
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(cx - 58, cy - 15);
  ctx.lineTo(cx + 58, cy - 15);
  ctx.moveTo(cx - 58, cy + 15);
  ctx.lineTo(cx + 58, cy + 15);
  ctx.stroke();

  ctx.font = 'bold 15px Helvetica, Arial, sans-serif';
  ctx.fillText('VERIFIED', cx, cy - 2);

  ctx.font = 'bold 11px monospace';
  ctx.fillText((params.schoolCode || 'REGD').toUpperCase().slice(0, 14), cx, cy + 32);

  ctx.font = 'bold 10px Helvetica, Arial, sans-serif';
  ctx.fillText('PRINCIPAL OFFICE', cx, cy - 34);

  return canvas.toDataURL('image/png');
}
