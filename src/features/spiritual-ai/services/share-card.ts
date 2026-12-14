/**
 * A conversation, drawn as a picture the reader can keep or send.
 *
 * The card is composed on a canvas on the device: nothing about the
 * conversation is uploaded, and the answer text, its references and the
 * question stay exactly what the reader already has on screen.
 */

export type ShareTurn = {
  role: 'user' | 'assistant';
  text: string;
  /** References the answer actually cited, shown as one line under it. */
  references?: string[];
};

export type ShareCardInput = {
  title?: string;
  turns: ShareTurn[];
};

const WIDTH = 1080;
const PADDING = 72;
const BG = '#0d1411';
const CARD = '#141d19';
const GOLD = '#d9b45a';
const CREAM = '#f3ecdd';
const MUTED = '#a89f8d';
const BODY_FONT = '32px "Noto Naskh Arabic", "Segoe UI", "Tahoma", system-ui, sans-serif';
const TITLE_FONT = '44px "Noto Naskh Arabic", "Segoe UI", "Tahoma", system-ui, sans-serif';
const SMALL_FONT = '26px "Noto Naskh Arabic", "Segoe UI", "Tahoma", system-ui, sans-serif';
const LINE_HEIGHT = 1.85;

const MAX_TURNS = 8;
const MAX_TURN_CHARS = 1600;
const MAX_TOTAL_CHARS = 6000;

function clamp(text: string, limit: number): string {
  const clean = text.replace(/\s+\n/g, '\n').trim();
  return clean.length > limit ? `${clean.slice(0, limit).trim()}…` : clean;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth || !line) {
        line = candidate;
      } else {
        lines.push(line);
        line = word;
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

type Block =
  | { kind: 'title'; lines: string[] }
  | { kind: 'turn'; role: 'user' | 'assistant'; lines: string[]; references: string[] };

function buildBlocks(ctx: CanvasRenderingContext2D, input: ShareCardInput): Block[] {
  const inner = WIDTH - PADDING * 2 - 48;
  const blocks: Block[] = [];
  const title = input.title?.trim();
  if (title) {
    ctx.font = TITLE_FONT;
    blocks.push({ kind: 'title', lines: wrap(ctx, clamp(title, 80), inner) });
  }
  let budget = MAX_TOTAL_CHARS;
  for (const turn of input.turns.slice(-MAX_TURNS)) {
    if (budget <= 0) break;
    const text = clamp(turn.text, Math.min(MAX_TURN_CHARS, budget));
    budget -= text.length;
    if (!text) continue;
    ctx.font = BODY_FONT;
    blocks.push({
      kind: 'turn',
      role: turn.role,
      lines: wrap(ctx, text, inner),
      references: turn.role === 'assistant' ? (turn.references ?? []).slice(0, 6) : [],
    });
  }
  return blocks;
}

function measureHeight(ctx: CanvasRenderingContext2D, blocks: Block[]): number {
  let height = PADDING + 96; // header
  for (const block of blocks) {
    if (block.kind === 'title') {
      height += block.lines.length * 44 * 1.6 + 28;
      continue;
    }
    height += 28 + block.lines.length * 32 * LINE_HEIGHT + 36;
    if (block.references.length > 0) height += 18 + block.references.length * 26 * 1.7;
    height += 24; // the gap between cards, so the footer never lands on the last one
  }
  return height + 96; // footer
}

/** The whole card as a PNG blob, or null when the device cannot draw it. */
export async function conversationImageBlob(input: ShareCardInput): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;
  const measureCanvas = document.createElement('canvas');
  const measureCtx = measureCanvas.getContext('2d');
  if (!measureCtx) return null;

  const blocks = buildBlocks(measureCtx, input);
  if (blocks.length === 0) return null;

  const height = Math.min(measureHeight(measureCtx, blocks), 8000);
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(scale, scale);
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';

  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, WIDTH, height);

  // Header
  ctx.fillStyle = GOLD;
  ctx.font = TITLE_FONT;
  ctx.fillText('ذِكر', WIDTH - PADDING, PADDING - 6);
  ctx.fillStyle = MUTED;
  ctx.font = SMALL_FONT;
  ctx.fillText('الرفيق الروحاني', WIDTH - PADDING, PADDING + 56);

  let y = PADDING + 128;
  for (const block of blocks) {
    if (block.kind === 'title') {
      ctx.fillStyle = CREAM;
      ctx.font = TITLE_FONT;
      for (const line of block.lines) {
        ctx.fillText(line, WIDTH - PADDING, y);
        y += 44 * 1.6;
      }
      y += 28;
      continue;
    }

    const innerWidth = WIDTH - PADDING * 2;
    const boxHeight =
      28 +
      block.lines.length * 32 * LINE_HEIGHT +
      36 +
      (block.references.length > 0 ? 18 + block.references.length * 26 * 1.7 : 0);

    ctx.fillStyle = CARD;
    ctx.beginPath();
    const radius = 24;
    const x = PADDING;
    const w = innerWidth;
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + boxHeight - radius);
    ctx.quadraticCurveTo(x + w, y + boxHeight, x + w - radius, y + boxHeight);
    ctx.lineTo(x + radius, y + boxHeight);
    ctx.quadraticCurveTo(x, y + boxHeight, x, y + boxHeight - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.fill();

    let inner = y + 28;
    ctx.font = BODY_FONT;
    ctx.fillStyle = block.role === 'user' ? GOLD : CREAM;
    for (const line of block.lines) {
      ctx.fillText(line, WIDTH - PADDING - 24, inner);
      inner += 32 * LINE_HEIGHT;
    }
    inner += 8;
    if (block.references.length > 0) {
      ctx.font = SMALL_FONT;
      ctx.fillStyle = MUTED;
      for (const reference of block.references) {
        ctx.fillText(reference, WIDTH - PADDING - 24, inner);
        inner += 26 * 1.7;
      }
    }
    y += boxHeight + 24;
  }

  // Footer
  ctx.font = SMALL_FONT;
  ctx.fillStyle = MUTED;
  ctx.fillText('zikrmediaofficial.dpdns.org', WIDTH - PADDING, height - 64);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

/** Hands the picture to the share sheet, or downloads it when there is none. */
export async function shareConversationImage(input: ShareCardInput, filename: string): Promise<'shared' | 'downloaded' | 'failed'> {
  const blob = await conversationImageBlob(input);
  if (!blob) return 'failed';
  const safeName = (filename.trim() || 'zikr-conversation').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 60);
  const file = new File([blob], `${safeName}.png`, { type: 'image/png' });
  const canShareFiles =
    typeof navigator !== 'undefined' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] });
  if (canShareFiles) {
    try {
      await navigator.share({ files: [file], title: safeName });
      return 'shared';
    } catch (error) {
      if ((error as { name?: string })?.name === 'AbortError') return 'shared';
      // Fall through to a download when the sheet refuses the file.
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${safeName}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}
