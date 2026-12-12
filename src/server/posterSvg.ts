import { GoogleGenAI, ImageTask, ThinkingLevel } from '@google/genai';
import { DAY_NAMES, formatCutoffLabel, type CutoffConfig } from '../lib/mealRules.ts';

export type PosterEngine = 'template' | 'gemini_free' | 'nano_banana_3';

export interface WeeklyMenuPosterInput {
  pgName: string;
  city: string;
  cutoffs: CutoffConfig;
  menuByDay: Array<{
    dayOfWeek: number;
    breakfast: string[];
    lunch: string[];
    dinner: string[];
  }>;
  customNote?: string;
  themeColor?: string;
}

export interface GeneratedPosterResult {
  svg: string;
  previewPngDataUrl?: string;
  engineUsed: PosterEngine;
}

function getStandardAi(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

function getImageBetaAi(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      apiVersion: 'v1beta',
      timeout: 300_000,
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function truncateText(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1)}…`;
}

/**
 * Free, zero-API-cost deterministic layered SVG weekly mess board poster.
 * Organized into clean semantic <g> layers so owners can toggle, reorder,
 * edit <text> live, recolor, and export .svg immediately.
 */
export function buildTemplateWeeklyPosterSvg(input: WeeklyMenuPosterInput): string {
  const accent = /^#[0-9a-fA-F]{6}$/.test(input.themeColor ?? '') ? input.themeColor! : '#059669';
  const sortedDays = [1, 2, 3, 4, 5, 6, 0].map((dow) => {
    const found = input.menuByDay.find((d) => d.dayOfWeek === dow);
    return {
      dayName: DAY_NAMES[dow],
      breakfast: found?.breakfast.join(', ') || '—',
      lunch: found?.lunch.join(', ') || '—',
      dinner: found?.dinner.join(', ') || '—',
    };
  });

  const rowsMarkup = sortedDays
    .map((day, idx) => {
      const y = 266 + idx * 84;
      const rowBg = idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
      return `
      <g id="layer-day-${day.dayName.toLowerCase()}" data-layer-name="${day.dayName} Menu">
        <rect x="44" y="${y}" width="712" height="74" rx="12" fill="${rowBg}" stroke="#E2E8F0" stroke-width="1.2" />
        <rect x="44" y="${y}" width="112" height="74" rx="12" fill="#0F172A" />
        <text x="100" y="${y + 43}" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="14" font-weight="700" fill="#FFFFFF">${escapeXml(day.dayName.slice(0, 3).toUpperCase())}</text>
        <text x="174" y="${y + 27}" font-family="DM Sans, sans-serif" font-size="12" font-weight="700" fill="#0F172A">B: ${escapeXml(truncateText(day.breakfast, 48))}</text>
        <text x="174" y="${y + 46}" font-family="DM Sans, sans-serif" font-size="12" font-weight="500" fill="#334155">L: ${escapeXml(truncateText(day.lunch, 48))}</text>
        <text x="174" y="${y + 64}" font-family="DM Sans, sans-serif" font-size="12" font-weight="500" fill="#475569">D: ${escapeXml(truncateText(day.dinner, 48))}</text>
      </g>`;
    })
    .join('\n');

  const bfCut = formatCutoffLabel('breakfast', input.cutoffs);
  const lnCut = formatCutoffLabel('lunch', input.cutoffs);
  const dnCut = formatCutoffLabel('dinner', input.cutoffs);
  const note = input.customNote?.trim() || 'Opt out before cut-off on ThaliCount to help prevent food waste.';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1020" width="800" height="1020">
  <g id="layer-backdrop" data-layer-name="Background Canvas">
    <rect width="800" height="1020" rx="24" fill="#F8FAFC" />
    <rect x="20" y="20" width="760" height="980" rx="20" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2" />
  </g>
  <g id="layer-header-banner" data-layer-name="Header Banner">
    <rect x="44" y="44" width="712" height="142" rx="16" fill="${accent}" />
    <circle cx="716" cy="84" r="56" fill="#FFFFFF" fill-opacity="0.1" />
    <circle cx="672" cy="148" r="32" fill="#FFFFFF" fill-opacity="0.08" />
    <text x="72" y="96" font-family="Plus Jakarta Sans, sans-serif" font-size="30" font-weight="700" fill="#FFFFFF">${escapeXml(input.pgName)}</text>
    <text x="72" y="128" font-family="DM Sans, sans-serif" font-size="16" font-weight="500" fill="#ECFDF5">Weekly Kitchen Menu · ${escapeXml(input.city)}</text>
    <text x="72" y="162" font-family="JetBrains Mono, monospace" font-size="12" font-weight="500" fill="#D1FAE5">Cut-offs (IST): Breakfast ${escapeXml(bfCut)} · Lunch ${escapeXml(lnCut)} · Dinner ${escapeXml(dnCut)}</text>
  </g>
  <g id="layer-column-header" data-layer-name="Legend Header">
    <rect x="44" y="206" width="712" height="44" rx="10" fill="#F1F5F9" />
    <text x="100" y="233" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="12" font-weight="700" fill="#334155">DAY</text>
    <text x="174" y="233" font-family="Plus Jakarta Sans, sans-serif" font-size="12" font-weight="700" fill="#334155">BREAKFAST (B) · LUNCH (L) · DINNER (D)</text>
  </g>
  <g id="layer-menu-grid" data-layer-name="Weekly Menu Schedule">
    ${rowsMarkup}
  </g>
  <g id="layer-footer-note" data-layer-name="Footer &amp; Cut-off Notice">
    <rect x="44" y="876" width="712" height="96" rx="14" fill="#0F172A" />
    <text x="72" y="914" font-family="Plus Jakarta Sans, sans-serif" font-size="15" font-weight="700" fill="#FFFFFF">Help Us Cook the Right Quantity</text>
    <text x="72" y="942" font-family="DM Sans, sans-serif" font-size="13" fill="#CBD5E1">${escapeXml(truncateText(note, 82))}</text>
  </g>
</svg>`;
}

function buildPosterPrompt(input: WeeklyMenuPosterInput): string {
  const lines = [1, 2, 3, 4, 5, 6, 0].map((dow) => {
    const found = input.menuByDay.find((d) => d.dayOfWeek === dow);
    return `${DAY_NAMES[dow]}: Breakfast (${found?.breakfast.join(', ') || 'TBD'}), Lunch (${found?.lunch.join(', ') || 'TBD'}), Dinner (${found?.dinner.join(', ') || 'TBD'})`;
  });
  return `Design a clean, crisp, modern Indian PG dining hall Weekly Menu Board poster as a layered vector SVG (viewBox="0 0 800 1000") for "${input.pgName}" in ${input.city}.
Use a clean white/slate neutral canvas with deep emerald (#059669) accent header and subtle geometric Indian thali motif accents.
Include these exact weekly meals clearly organized in named <g id="layer-..." data-layer-name="..."> groups (Background, Header Banner, Decorative Thali Accent, Weekly Menu Grid, Cut-off Times Footer):
${lines.join('\n')}
Cut-off times (Asia/Kolkata IST): Breakfast ${formatCutoffLabel('breakfast', input.cutoffs)}, Lunch ${formatCutoffLabel('lunch', input.cutoffs)}, Dinner ${formatCutoffLabel('dinner', input.cutoffs)}.
${input.customNote ? `Footer note: ${input.customNote}` : ''}
Make all text crisp, well-spaced, legible <text> elements without overlap.`;
}

export async function generateLayeredMenuPoster(
  input: WeeklyMenuPosterInput,
  engine: PosterEngine,
): Promise<GeneratedPosterResult> {
  if (engine === 'template') {
    return {
      svg: buildTemplateWeeklyPosterSvg(input),
      engineUsed: 'template',
    };
  }

  if (engine === 'gemini_free') {
    const ai = getStandardAi();
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: buildPosterPrompt(input),
      config: {
        systemInstruction:
          'You are an expert SVG graphic designer. Return ONLY raw valid <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000">...</svg> markup with 4-6 distinct semantic <g id="..." data-layer-name="..."> layers and readable <text> nodes. Do not wrap in markdown code fences or include any prose.',
      },
    });
    const raw = (response.text ?? '').trim();
    const match = raw.match(/<svg[\s\S]*<\/svg>/i);
    if (!match) {
      throw new Error('Model did not return valid SVG markup. Try regenerating.');
    }
    return {
      svg: match[0],
      engineUsed: 'gemini_free',
    };
  }

  // Dedicated v1beta client for Nano Banana 3 Layered SVG (ImageTask.SVG_LAYERING)
  const imageBetaAi = getImageBetaAi();
  const response = await imageBetaAi.models.generateContent({
    model: 'gemini-nano-banana-3',
    contents: {
      parts: [{ text: buildPosterPrompt(input) }],
    },
    config: {
      imageConfig: {
        task: ImageTask.SVG_LAYERING,
      },
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.MEDIUM,
      },
    },
  });

  let svgText: string | null = null;
  let previewPngDataUrl: string | undefined;

  for (const part of response.candidates?.[0]?.content?.parts ?? []) {
    if (part.thought) continue;
    if (part.inlineData?.data) {
      const mime = part.inlineData.mimeType ?? '';
      if (mime === 'image/svg+xml' || mime.includes('svg')) {
        svgText = Buffer.from(part.inlineData.data, 'base64').toString('utf-8');
      } else if (mime.startsWith('image/')) {
        previewPngDataUrl = `data:${mime};base64,${part.inlineData.data}`;
      }
    }
  }

  if (!svgText) {
    throw new Error('Nano Banana 3 did not return an image/svg+xml layer payload.');
  }

  return {
    svg: svgText,
    previewPngDataUrl,
    engineUsed: 'nano_banana_3',
  };
}
