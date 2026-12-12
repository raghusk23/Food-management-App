import React, { useEffect, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  ArrowDown,
  ArrowUp,
  Download,
  Eye,
  EyeOff,
  Layers,
  Palette,
  RefreshCw,
  Type as TypeIcon,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';

type PosterEngine = 'template' | 'gemini_free' | 'nano_banana_3';

interface SvgLayerItem {
  index: number;
  id: string;
  label: string;
  visible: boolean;
  primaryFill: string;
}

interface SvgTextItem {
  index: number;
  text: string;
}

const ACCENT_SWATCHES = [
  { label: 'Emerald', hex: '#059669' },
  { label: 'Slate', hex: '#0F172A' },
  { label: 'Amber', hex: '#B45309' },
  { label: 'Cobalt', hex: '#1D4ED8' },
  { label: 'Maroon', hex: '#881337' },
];

export const SvgLayerStudio: React.FC<{ pgName: string }> = ({ pgName }) => {
  const [engine, setEngine] = useState<PosterEngine>('template');
  const [themeColor, setThemeColor] = useState('#059669');
  const [customNote, setCustomNote] = useState(
    'Opt out before cut-off on ThaliCount so our kitchen cooks the right quantity.',
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sanitizedSvg, setSanitizedSvg] = useState<string | null>(null);
  const [activeEngineUsed, setActiveEngineUsed] = useState<PosterEngine | null>(null);

  const [layers, setLayers] = useState<SvgLayerItem[]>([]);
  const [texts, setTexts] = useState<SvgTextItem[]>([]);
  const [inspectorTab, setInspectorTab] = useState<'layers' | 'text'>('layers');

  const previewHostRef = useRef<HTMLDivElement | null>(null);

  const inspectMountedSvg = () => {
    const host = previewHostRef.current;
    if (!host) return;
    const svgEl = host.querySelector('svg');
    if (!svgEl) return;

    svgEl.style.width = '100%';
    svgEl.style.height = 'auto';
    svgEl.style.display = 'block';

    const directGroups = Array.from(svgEl.children).filter(
      (el) => el.tagName.toLowerCase() === 'g',
    ) as SVGGElement[];

    const parsedLayers: SvgLayerItem[] = directGroups.map((g, idx) => {
      const label =
        g.getAttribute('data-layer-name') ||
        g.getAttribute('id') ||
        `Layer ${idx + 1}`;
      const shapeWithFill = g.querySelector('[fill]:not([fill="none"])');
      const rawFill = shapeWithFill?.getAttribute('fill') || '#059669';
      const hexMatch = /^#[0-9a-fA-F]{6}$/.test(rawFill) ? rawFill : '#059669';
      return {
        index: idx,
        id: g.getAttribute('id') || `layer-${idx}`,
        label,
        visible: g.style.display !== 'none',
        primaryFill: hexMatch,
      };
    });

    const textNodes = Array.from(svgEl.querySelectorAll('text'));
    const parsedTexts: SvgTextItem[] = textNodes.map((t, idx) => ({
      index: idx,
      text: t.textContent ?? '',
    }));

    setLayers(parsedLayers);
    setTexts(parsedTexts);
  };

  useEffect(() => {
    const host = previewHostRef.current;
    if (!host || !sanitizedSvg) return;
    host.innerHTML = sanitizedSvg;
    inspectMountedSvg();
  }, [sanitizedSvg]);

  const handleGenerate = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/owner/menu-poster', {
        method: 'POST',
        body: JSON.stringify({ engine, customNote, themeColor }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not generate layered SVG.');
      }
      const clean = DOMPurify.sanitize(String(data.svg ?? ''), {
        USE_PROFILES: { svg: true },
        ADD_ATTR: ['data-layer-name'],
      });
      if (!clean.includes('<svg')) {
        throw new Error('Returned graphic did not contain a valid SVG root.');
      }
      setSanitizedSvg(clean);
      setActiveEngineUsed(data.engineUsed ?? engine);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Generation failed.');
    } finally {
      setLoading(false);
    }
  };

  const getDirectGroups = (): SVGGElement[] => {
    const svgEl = previewHostRef.current?.querySelector('svg');
    if (!svgEl) return [];
    return Array.from(svgEl.children).filter(
      (el) => el.tagName.toLowerCase() === 'g',
    ) as SVGGElement[];
  };

  const toggleLayerVisibility = (idx: number) => {
    const groups = getDirectGroups();
    const target = groups[idx];
    if (!target) return;
    target.style.display = target.style.display === 'none' ? '' : 'none';
    inspectMountedSvg();
  };

  const moveLayer = (idx: number, direction: -1 | 1) => {
    const svgEl = previewHostRef.current?.querySelector('svg');
    const groups = getDirectGroups();
    const target = groups[idx];
    const swapIdx = idx + direction;
    if (!svgEl || !target || swapIdx < 0 || swapIdx >= groups.length) return;
    const sibling = groups[swapIdx];
    if (direction === -1) {
      svgEl.insertBefore(target, sibling);
    } else {
      svgEl.insertBefore(sibling, target);
    }
    inspectMountedSvg();
  };

  const recolorLayer = (idx: number, hex: string) => {
    const groups = getDirectGroups();
    const target = groups[idx];
    if (!target) return;
    const primaryShape = target.querySelector('rect, path, circle, polygon');
    if (primaryShape) {
      primaryShape.setAttribute('fill', hex);
    }
    inspectMountedSvg();
  };

  const updateTextNode = (idx: number, value: string) => {
    const svgEl = previewHostRef.current?.querySelector('svg');
    if (!svgEl) return;
    const textNodes = Array.from(svgEl.querySelectorAll('text'));
    if (textNodes[idx]) {
      textNodes[idx].textContent = value;
      setTexts((prev) => prev.map((t) => (t.index === idx ? { ...t, text: value } : t)));
    }
  };

  const exportSvgFile = () => {
    const svgEl = previewHostRef.current?.querySelector('svg');
    if (!svgEl) return;
    const serializer = new XMLSerializer();
    const serialized = serializer.serializeToString(svgEl);
    const blob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const slug = pgName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    link.href = url;
    link.download = `${slug || 'pg'}-weekly-menu.svg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <section className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h3 className="text-lg font-bold text-slate-900">Editable Menu Board Poster</h3>
          <p className="mt-1 text-sm text-slate-600">
            Generate a layered vector SVG poster of your weekly menu for the dining hall or WhatsApp. Toggle layers, edit copy live, restyle colors, and export as <span className="font-mono text-xs">.svg</span>.
          </p>
        </div>
        {sanitizedSvg && (
          <button
            type="button"
            onClick={exportSvgFile}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-4 w-4" />
            Export .svg
          </button>
        )}
      </div>

      {/* Controls */}
      <div className="mt-5 grid grid-cols-1 lg:grid-cols-3 gap-4 border-t border-slate-100 pt-5">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Poster Engine
          </label>
          <select
            value={engine}
            onChange={(e) => setEngine(e.target.value as PosterEngine)}
            className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
          >
            <option value="template">Instant Mess Board (Free — Offline Ready)</option>
            <option value="gemini_free">Gemini 4 Hydrogen AI SVG (Free Tier)</option>
            <option value="nano_banana_3">Nano Banana 3 SVG Layering (Paid API Key)</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Dining Hall Footer Note
          </label>
          <input
            type="text"
            value={customNote}
            onChange={(e) => setCustomNote(e.target.value)}
            maxLength={140}
            placeholder="Reminder for renters..."
            className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Header Accent
          </label>
          <div className="flex items-center gap-2 min-h-[44px]">
            {ACCENT_SWATCHES.map((swatch) => (
              <button
                key={swatch.hex}
                type="button"
                onClick={() => setThemeColor(swatch.hex)}
                aria-label={swatch.label}
                className={`h-8 w-8 rounded-lg border-2 transition-transform cursor-pointer ${
                  themeColor === swatch.hex
                    ? 'border-slate-900 scale-110'
                    : 'border-transparent'
                }`}
                style={{ backgroundColor: swatch.hex }}
              />
            ))}
            <button
              type="button"
              onClick={handleGenerate}
              disabled={loading}
              className="ml-auto inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              {loading ? 'Generating...' : sanitizedSvg ? 'Regenerate' : 'Generate Board'}
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <p className="font-semibold">Poster generation issue</p>
          <p className="mt-0.5 text-xs text-rose-700">{error}</p>
          {engine === 'nano_banana_3' && (
            <p className="mt-1.5 text-xs text-rose-700">
              Nano Banana 3 requires a billing-enabled API key in Settings &gt; Secrets. Switch to <strong>Instant Mess Board (Free)</strong> or <strong>Gemini 4 Hydrogen AI SVG (Free Tier)</strong> to generate at no cost.
            </p>
          )}
        </div>
      )}

      {sanitizedSvg && (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Interactive SVG Canvas */}
          <div className="lg:col-span-7 rounded-2xl bg-slate-100 p-4 border border-slate-200">
            <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
              <span>
                Live Vector Preview · {layers.length} layers · {texts.length} text nodes
              </span>
              {activeEngineUsed && (
                <span>
                  {activeEngineUsed === 'template'
                    ? 'Instant Mess Board'
                    : activeEngineUsed === 'gemini_free'
                      ? 'Gemini 4 Hydrogen'
                      : 'Nano Banana 3'}
                </span>
              )}
            </div>
            <div
              ref={previewHostRef}
              className="overflow-hidden rounded-xl bg-white shadow-sm"
            />
          </div>

          {/* Layer & Text Inspector */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex items-center gap-1 rounded-xl bg-slate-200/70 p-1">
              <button
                type="button"
                onClick={() => setInspectorTab('layers')}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  inspectorTab === 'layers'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                Layers ({layers.length})
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('text')}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  inspectorTab === 'text'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <TypeIcon className="h-3.5 w-3.5" />
                Edit Text ({texts.length})
              </button>
            </div>

            {inspectorTab === 'layers' ? (
              <div className="mt-3 space-y-2 max-h-[520px] overflow-y-auto pr-1">
                {layers.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center">
                    No top-level &lt;g&gt; groups detected in this SVG.
                  </p>
                ) : (
                  layers.map((layer) => (
                    <div
                      key={`${layer.id}-${layer.index}`}
                      className="flex items-center gap-2 rounded-xl bg-white border border-slate-200 px-3 py-2"
                    >
                      <button
                        type="button"
                        onClick={() => toggleLayerVisibility(layer.index)}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                        aria-label={layer.visible ? 'Hide layer' : 'Show layer'}
                      >
                        {layer.visible ? (
                          <Eye className="h-4 w-4 text-emerald-600" />
                        ) : (
                          <EyeOff className="h-4 w-4 text-slate-400" />
                        )}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-slate-800">
                          {layer.label}
                        </p>
                        <p className="text-[11px] font-mono text-slate-400 truncate">
                          #{layer.id}
                        </p>
                      </div>
                      <label
                        className="relative flex items-center justify-center min-h-[36px] min-w-[36px] rounded-lg hover:bg-slate-100 cursor-pointer"
                        title="Change primary fill color"
                      >
                        <Palette className="h-4 w-4 text-slate-600" />
                        <input
                          type="color"
                          value={layer.primaryFill}
                          onChange={(e) => recolorLayer(layer.index, e.target.value)}
                          className="sr-only"
                        />
                      </label>
                      <button
                        type="button"
                        disabled={layer.index === 0}
                        onClick={() => moveLayer(layer.index, -1)}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                        aria-label="Send backward"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={layer.index === layers.length - 1}
                        onClick={() => moveLayer(layer.index, 1)}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                        aria-label="Bring forward"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            ) : (
              <div className="mt-3 space-y-2 max-h-[520px] overflow-y-auto pr-1">
                {texts.map((item) => (
                  <div key={item.index} className="rounded-xl bg-white border border-slate-200 p-2.5">
                    <label className="block text-[11px] font-mono text-slate-400 mb-1">
                      Text #{item.index + 1}
                    </label>
                    <input
                      type="text"
                      value={item.text}
                      onChange={(e) => updateTextNode(item.index, e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
