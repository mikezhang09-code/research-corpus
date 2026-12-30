"use client";

// Readable "Analysis" view for the value-investing data files (inputs,
// validation, DCF / residual-income outputs, management ledger). Each known
// file type gets a headline panel plus tables and small SVG charts; every
// field the panel does not use is still shown under "Other fields" through a
// generic renderer, so nothing in the file is hidden. Labels follow the app
// language (EN / 中文) and keep the raw field name next to them.

import { useMemo, useState, type ReactNode } from "react";
import { ChevronRight, ExternalLink } from "lucide-react";
import { useLanguage } from "@/hooks/use-language";
import {
  KIND_LABEL, detectValuation, fieldLabel, fmtNumber, fmtPlain, fmtScalar, isNum, isObj, isRiEngine,
  type Obj, type ValuationKind,
} from "@/lib/valuation-json";

type Lang = "en" | "zh";
const t = (lang: Lang, en: string, zh: string) => (lang === "zh" ? zh : en);

// ---------------------------------------------------------------------------
// Small building blocks
// ---------------------------------------------------------------------------

const STATUS_TONE: Record<string, string> = {
  PASS: "bg-sage/15 text-sage border-sage/40",
  VERIFIED: "bg-sage/15 text-sage border-sage/40",
  USABLE: "bg-sage/15 text-sage border-sage/40",
  NOTE: "bg-sky/10 text-sky border-sky/40",
  FLAG: "bg-ochre/15 text-ochre border-ochre/50",
  QUALIFIED: "bg-ochre/15 text-ochre border-ochre/50",
  PROVISIONAL: "bg-ochre/15 text-ochre border-ochre/50",
  CONDITIONAL: "bg-ochre/15 text-ochre border-ochre/50",
  SKIP: "bg-paper-deep text-ink-mute border-rule",
  GAP: "bg-terracotta/15 text-terracotta border-terracotta/50",
  CONFLICT: "bg-terracotta/20 text-terracotta border-terracotta/60",
  VOID: "bg-terracotta/15 text-terracotta border-terracotta/50",
  INCOMPLETE: "bg-terracotta/15 text-terracotta border-terracotta/50",
  UNVERIFIED: "bg-terracotta/15 text-terracotta border-terracotta/50",
  FAIL: "bg-terracotta/15 text-terracotta border-terracotta/50",
};

function Badge({ text }: { text: string }) {
  const tone = STATUS_TONE[text.toUpperCase()] ?? "bg-paper-deep text-ink-fade border-rule";
  return (
    <span className={`inline-flex items-center h-5 px-1.5 rounded-[1px] border font-mono text-[10px] tracking-[0.12em] uppercase whitespace-nowrap ${tone}`}>
      {text}
    </span>
  );
}

/** Field label in the chosen language with the raw JSON key beside it. */
function Label({ k, lang, className = "" }: { k: string; lang: Lang; className?: string }) {
  const label = fieldLabel(k, lang);
  return (
    <span className={`inline-flex items-baseline gap-1.5 flex-wrap ${className}`}>
      <span>{label}</span>
      {label !== k && <code className="font-mono text-[9.5px] text-ink-mute/80 tracking-normal normal-case">{k}</code>}
    </span>
  );
}

function Section({ title, sub, children, open = true }: { title: ReactNode; sub?: ReactNode; children: ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group border border-rule rounded-[2px] bg-paper-light/60">
      <summary className="flex items-center gap-2 cursor-pointer select-none px-4 py-2.5 list-none [&::-webkit-details-marker]:hidden">
        <ChevronRight className="h-3.5 w-3.5 text-ink-mute transition-transform group-open:rotate-90 shrink-0" />
        <span className="font-mono text-[10.5px] tracking-[0.16em] uppercase text-ink">{title}</span>
        {sub && <span className="font-mono text-[10px] text-ink-mute normal-case tracking-normal truncate">{sub}</span>}
      </summary>
      <div className="px-4 pb-4 pt-1 space-y-3">{children}</div>
    </details>
  );
}

function Stat({ label, value, sub, tone }: { label: ReactNode; value: ReactNode; sub?: ReactNode; tone?: "good" | "bad" | "warn" }) {
  const toneCls = tone === "good" ? "text-sage" : tone === "bad" ? "text-terracotta" : tone === "warn" ? "text-ochre" : "text-ink";
  return (
    <div className="border border-rule rounded-[2px] bg-vellum px-3.5 py-2.5 min-w-0">
      <div className="font-mono text-[9.5px] tracking-[0.14em] uppercase text-ink-mute">{label}</div>
      <div className={`font-serif-display text-[22px] leading-tight mt-0.5 ${toneCls}`}>{value}</div>
      {sub && <div className="text-[11px] text-ink-fade mt-0.5 leading-snug">{sub}</div>}
    </div>
  );
}

function StatGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2.5">{children}</div>;
}

function Prose({ children }: { children: ReactNode }) {
  return <p className="text-[12.5px] leading-relaxed text-ink-soft whitespace-pre-wrap break-words">{children}</p>;
}

/** A link only for plain http(s) addresses found in the user's own file. */
function MaybeLink({ text }: { text: string }) {
  if (/^https?:\/\/\S+$/.test(text)) {
    return (
      <a href={text} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sky underline decoration-dotted underline-offset-2 break-all">
        {text.length > 70 ? text.slice(0, 67) + "…" : text} <ExternalLink className="h-3 w-3 shrink-0" />
      </a>
    );
  }
  return <>{text}</>;
}

function ScalarText({ k, v }: { k: string; v: unknown }) {
  if (v == null) return <span className="text-ink-mute/60 italic">—</span>;
  if (typeof v === "boolean") return <span className={v ? "text-sage" : "text-ink-fade"}>{v ? "✓ yes" : "✗ no"}</span>;
  if (isNum(v)) return <span className={`font-mono tabular-nums ${v < 0 ? "text-terracotta" : ""}`}>{fmtNumber(k, v)}</span>;
  const s = String(v);
  if (/^[A-Z_]{3,}$/.test(s) && s in STATUS_TONE) return <Badge text={s} />;
  return <MaybeLink text={s} />;
}

// ---------------------------------------------------------------------------
// Generic renderer: makes any JSON value readable (the "nothing hidden" net)
// ---------------------------------------------------------------------------

const isScalar = (v: unknown) => v == null || typeof v !== "object";
const NOTE_SUFFIXES = ["_basis", "_reason", "_note"];

/** Key/value grid; `x_basis` / `x_reason` / `x_note` siblings print under `x`. */
function KVGrid({ obj, lang, keys }: { obj: Obj; lang: Lang; keys?: string[] }) {
  const list = keys ?? Object.keys(obj);
  const attached = new Set<string>();
  for (const k of list) for (const s of NOTE_SUFFIXES) if (`${k}${s}` in obj) attached.add(`${k}${s}`);
  const rows = list.filter((k) => !attached.has(k));
  const scalars = rows.filter((k) => isScalar(obj[k]) && !(typeof obj[k] === "string" && (obj[k] as string).length > 90));
  const others = rows.filter((k) => !scalars.includes(k));
  return (
    <div className="space-y-3">
      {scalars.length > 0 && (
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5">
          {scalars.map((k) => (
            <div key={k} className="flex flex-col gap-0.5 border-b border-rule-light/70 pb-1.5 min-w-0">
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-[12px] text-ink-fade min-w-0"><Label k={k} lang={lang} /></dt>
                <dd className="text-[12.5px] text-ink text-right shrink-0 max-w-[60%] break-words"><ScalarText k={k} v={obj[k]} /></dd>
              </div>
              {NOTE_SUFFIXES.map((s) => (`${k}${s}` in obj ? (
                <p key={s} className="text-[11px] leading-snug text-ink-mute whitespace-pre-wrap break-words">{String(obj[`${k}${s}`] ?? "")}</p>
              ) : null))}
            </div>
          ))}
        </dl>
      )}
      {others.map((k) => (
        <div key={k} className="space-y-1">
          <div className="font-mono text-[10px] tracking-[0.12em] uppercase text-ink-mute"><Label k={k} lang={lang} /></div>
          <Smart value={obj[k]} k={k} lang={lang} depth={1} />
          {NOTE_SUFFIXES.map((s) => (`${k}${s}` in obj ? <Prose key={s}>{String(obj[`${k}${s}`] ?? "")}</Prose> : null))}
        </div>
      ))}
    </div>
  );
}

function NestedCell({ v, k, lang }: { v: unknown; k: string; lang: Lang }) {
  const preview = JSON.stringify(v);
  return (
    <details className="max-w-[28rem]">
      <summary className="cursor-pointer text-sage underline decoration-dotted underline-offset-2 truncate list-none">
        {preview.length > 60 ? preview.slice(0, 57) + "…" : preview}
      </summary>
      <div className="mt-1.5"><Smart value={v} k={k} lang={lang} depth={3} /></div>
    </details>
  );
}

/** A table from rows of objects; nested cells open in place. */
export function DataTable({
  rows, lang, columns, highlight, labelCols = true,
}: {
  rows: Obj[];
  lang: Lang;
  columns?: string[];
  highlight?: (row: Obj, i: number) => boolean;
  labelCols?: boolean;
}) {
  const cols = useMemo(() => {
    if (columns) return columns;
    const seen: string[] = [];
    for (const r of rows.slice(0, 500)) for (const k of Object.keys(r)) if (!seen.includes(k)) seen.push(k);
    return seen;
  }, [rows, columns]);
  return (
    <div className="overflow-x-auto border border-rule rounded-[2px]">
      <table className="w-full text-[12px] border-collapse">
        <thead className="bg-paper-deep/60">
          <tr>
            {cols.map((c) => (
              <th key={c} className="text-left align-bottom font-normal text-[10.5px] text-ink-fade px-2.5 py-1.5 border-b border-rule whitespace-nowrap">
                {labelCols ? <Label k={c} lang={lang} /> : c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className={`${highlight?.(r, i) ? "bg-ochre/10" : i % 2 ? "bg-paper-light/40" : ""} align-top`}>
              {cols.map((c) => {
                const v = r[c];
                const longText = typeof v === "string" && v.length > 60;
                return (
                  <td key={c} className={`px-2.5 py-1.5 border-b border-rule-light/60 ${isNum(v) ? "text-right whitespace-nowrap" : ""} ${longText ? "min-w-[16rem] text-[11.5px] text-ink-soft leading-snug" : ""}`}>
                    {isScalar(v) ? <ScalarText k={c} v={v} /> : <NestedCell v={v} k={c} lang={lang} />}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Generic renderer for any JSON value. */
export function Smart({ value, k = "", lang, depth = 0 }: { value: unknown; k?: string; lang: Lang; depth?: number }) {
  if (isScalar(value)) {
    if (typeof value === "string" && value.length > 90) return <Prose><MaybeLink text={value} /></Prose>;
    return <div className="text-[12.5px]"><ScalarText k={k} v={value} /></div>;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return <div className="text-[12px] text-ink-mute italic">{t(lang, "(empty)", "（空）")}</div>;
    if (value.every(isScalar)) {
      const allLong = value.every((x) => typeof x === "string" && x.length > 40);
      if (allLong) {
        return (
          <ul className="list-disc pl-5 space-y-1 text-[12.5px] text-ink-soft leading-relaxed">
            {value.map((x, i) => <li key={i} className="break-words">{String(x)}</li>)}
          </ul>
        );
      }
      return (
        <div className="flex flex-wrap gap-1.5">
          {value.map((x, i) => (
            <span key={i} className="px-1.5 py-0.5 border border-rule-light rounded-[1px] bg-vellum text-[11.5px]"><ScalarText k={k} v={x} /></span>
          ))}
        </div>
      );
    }
    if (value.every(isObj)) return <DataTable rows={value as Obj[]} lang={lang} />;
    if (value.every(Array.isArray)) {
      const rows = (value as unknown[][]).map((a) => Object.fromEntries(a.map((x, i) => [`col ${i + 1}`, x])));
      return <DataTable rows={rows} lang={lang} labelCols={false} />;
    }
    return <DataTable rows={value.map((x) => (isObj(x) ? x : { value: x }))} lang={lang} />;
  }
  const obj = value as Obj;
  const entries = Object.entries(obj);
  if (entries.length === 0) return <div className="text-[12px] text-ink-mute italic">{t(lang, "(empty)", "（空）")}</div>;
  // Map of flat records → one table with a key column.
  if (entries.length > 1 && entries.every(([, v]) => isObj(v) && Object.values(v).every(isScalar))) {
    const rows = entries.map(([key, v]) => ({ "(key)": key, ...(v as Obj) }));
    return <DataTable rows={rows} lang={lang} />;
  }
  if (depth >= 4) return <pre className="text-[11px] font-mono whitespace-pre-wrap break-words">{JSON.stringify(obj, null, 2)}</pre>;
  return <KVGrid obj={obj} lang={lang} />;
}

function OtherFields({ data, used, lang }: { data: Obj; used: string[]; lang: Lang }) {
  const rest = Object.keys(data).filter((k) => !used.includes(k));
  if (!rest.length) return null;
  return (
    <Section title={t(lang, "Other fields", "其他字段")} sub={rest.join(", ")} open={false}>
      <KVGrid obj={data} keys={rest} lang={lang} />
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Charts (plain SVG, themed through CSS variables)
// ---------------------------------------------------------------------------

/** Horizontal bars with optional reference lines (price, fair value). */
function HBarChart({
  bars, refs = [], unit = "",
}: {
  bars: { label: string; value: number | null; strong?: boolean; sub?: string }[];
  refs?: { label: string; value: number; color: string; dashed?: boolean }[];
  unit?: string;
}) {
  const vals = [...bars.map((b) => b.value ?? 0), ...refs.map((r) => r.value)];
  const max = Math.max(...vals, 0) * 1.08 || 1;
  const min = Math.min(...vals, 0);
  const W = 640, labelW = 170, rowH = 26, top = 18, H = top + bars.length * rowH + 8;
  const x = (v: number) => labelW + ((v - min) / (max - min)) * (W - labelW - 60);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-3xl" role="img">
      {bars.map((b, i) => {
        const y = top + i * rowH;
        const v = b.value;
        return (
          <g key={i}>
            <text x={labelW - 8} y={y + 15} textAnchor="end" fontSize="11" fill="var(--color-ink-fade)">{b.label.length > 26 ? b.label.slice(0, 25) + "…" : b.label}</text>
            {v != null && (
              <>
                <rect x={Math.min(x(0), x(v))} y={y + 4} width={Math.abs(x(v) - x(0))} height={rowH - 10} rx="1"
                  fill={b.strong ? "var(--color-ink-soft)" : "var(--color-sage)"} opacity={b.strong ? 0.85 : 0.75} />
                <text x={Math.max(x(0), x(v)) + 5} y={y + 15} fontSize="11" fill="var(--color-ink)" fontFamily="ui-monospace, monospace">
                  {fmtPlain(v, 2)}{unit}{b.sub ? `  ${b.sub}` : ""}
                </text>
              </>
            )}
          </g>
        );
      })}
      {refs.map((r, i) => (
        <g key={`ref${i}`}>
          <line x1={x(r.value)} x2={x(r.value)} y1={12} y2={H - 4} stroke={r.color} strokeWidth="1.5" strokeDasharray={r.dashed ? "4 3" : undefined} />
          <text x={x(r.value)} y={9} textAnchor="middle" fontSize="10" fill={r.color} fontFamily="ui-monospace, monospace">{r.label} {fmtPlain(r.value, 2)}</text>
        </g>
      ))}
    </svg>
  );
}

function Sparkline({ values }: { values: (number | null)[] }) {
  const pts = values.map((v, i) => [i, v] as const).filter(([, v]) => v != null) as [number, number][];
  if (pts.length < 2) return null;
  const W = 90, H = 24;
  const ys = pts.map(([, v]) => v);
  const lo = Math.min(...ys), hi = Math.max(...ys);
  const sx = (i: number) => (i / Math.max(values.length - 1, 1)) * (W - 4) + 2;
  const sy = (v: number) => (hi === lo ? H / 2 : H - 3 - ((v - lo) / (hi - lo)) * (H - 6));
  const d = pts.map(([i, v], j) => `${j ? "L" : "M"}${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join(" ");
  const zeroY = lo < 0 && hi > 0 ? sy(0) : null;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="inline-block align-middle">
      {zeroY != null && <line x1="0" x2={W} y1={zeroY} y2={zeroY} stroke="var(--color-rule)" strokeDasharray="2 2" />}
      <path d={d} fill="none" stroke="var(--color-terracotta)" strokeWidth="1.5" />
      {pts.map(([i, v]) => <circle key={i} cx={sx(i)} cy={sy(v)} r="1.6" fill="var(--color-terracotta)" />)}
    </svg>
  );
}

/** Merge adjacent equal text cells (a note repeated for every year prints once across them). */
function runs(values: unknown[], numeric: boolean): { v: unknown; span: number }[] {
  if (numeric) return values.map((v) => ({ v, span: 1 }));
  const out: { v: unknown; span: number }[] = [];
  for (const v of values) {
    const last = out[out.length - 1];
    if (last && typeof v === "string" && v === last.v) last.span++;
    else out.push({ v, span: 1 });
  }
  return out;
}

/** Metrics as rows × periods as columns, with a trend sparkline per numeric row. */
function YearTable({ periods, rows, lang }: { periods: string[]; rows: { key: string; values: unknown[] }[]; lang: Lang }) {
  return (
    <div className="overflow-x-auto border border-rule rounded-[2px]">
      <table className="w-full text-[12px] border-collapse">
        <thead className="bg-paper-deep/60">
          <tr>
            <th className="text-left font-normal text-[10.5px] text-ink-fade px-2.5 py-1.5 border-b border-rule sticky left-0 bg-paper-deep">{t(lang, "Metric", "指标")}</th>
            <th className="font-normal text-[10.5px] text-ink-fade px-2 py-1.5 border-b border-rule">{t(lang, "Trend", "趋势")}</th>
            {periods.map((p) => <th key={p} className="text-right font-mono font-normal text-[10.5px] text-ink-fade px-2.5 py-1.5 border-b border-rule whitespace-nowrap">{p}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const numeric = r.values.some(isNum);
            return (
              <tr key={r.key} className={i % 2 ? "bg-paper-light/40" : ""}>
                <td className="px-2.5 py-1.5 border-b border-rule-light/60 text-ink-fade whitespace-nowrap sticky left-0 bg-vellum"><Label k={r.key.split(".").pop() ?? r.key} lang={lang} />{r.key.includes(".") && <span className="ml-1 font-mono text-[9.5px] text-ink-mute">({r.key.split(".")[0]})</span>}</td>
                <td className="px-2 py-1 border-b border-rule-light/60">{numeric && <Sparkline values={r.values.map((v) => (isNum(v) ? v : null))} />}</td>
                {runs(r.values, numeric).map(({ v, span }, j) => (
                  <td key={j} colSpan={span} className={`px-2.5 py-1.5 border-b border-rule-light/60 ${isNum(v) ? "text-right whitespace-nowrap" : "text-[11px] text-ink-soft min-w-[9rem]"} ${span > 1 ? "border-x border-x-rule-light/60" : ""}`}>
                    {isScalar(v) ? <ScalarText k={r.key.split(".").pop() ?? r.key} v={v} /> : <NestedCell v={v} k={r.key} lang={lang} />}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Turn a list of per-period records into YearTable rows (one level of nesting flattened). */
function transposeRecords(recs: Obj[], periodKey: string): { periods: string[]; rows: { key: string; values: unknown[] }[] } {
  const periods = recs.map((r, i) => String(r[periodKey] ?? r.label ?? r.fy ?? `#${i + 1}`));
  const keys: string[] = [];
  const flat = recs.map((r) => {
    const o: Obj = {};
    for (const [k, v] of Object.entries(r)) {
      if (k === periodKey) continue;
      if (isObj(v) && Object.values(v).every(isScalar)) for (const [k2, v2] of Object.entries(v)) o[`${k}.${k2}`] = v2;
      else o[k] = v;
    }
    for (const k of Object.keys(o)) if (!keys.includes(k)) keys.push(k);
    return o;
  });
  // Numbers first, text rows (sources, notes) after.
  const numericKeys = keys.filter((k) => flat.some((o) => isNum(o[k])));
  const textKeys = keys.filter((k) => !numericKeys.includes(k));
  return { periods, rows: [...numericKeys, ...textKeys].map((k) => ({ key: k, values: flat.map((o) => o[k]) })) };
}

// ---------------------------------------------------------------------------
// Per-type views
// ---------------------------------------------------------------------------

function cur(data: Obj): string {
  return String(data.currency ?? data.price_currency ?? "");
}

function DcfOutputView({ d, lang }: { d: Obj; lang: Lang }) {
  const used: string[] = [];
  const take = (...ks: string[]) => { used.push(...ks); };
  const price = isNum(d.price_per_share) ? d.price_per_share : isNum(d.price) ? d.price : null;
  const fv = isNum(d.fair_value) ? d.fair_value : isNum(d.weighted_iv) ? d.weighted_iv : null;
  const zg = isNum(d.zero_growth_oe_value) ? d.zero_growth_oe_value : null;
  const r = isNum(d.discount_rate) ? d.discount_rate : null;
  const ir = isNum(d.implied_return_pct) ? d.implied_return_pct : null;
  const mos = isNum(d.fair_value_mos_pct) ? d.fair_value_mos_pct : null;
  const gate = isObj(d.data_gate) ? d.data_gate : null;
  const scen = Array.isArray(d.scenarios) ? (d.scenarios.filter(isObj) as Obj[]) : [];
  const c = cur(d);
  take("ticker", "price", "price_per_share", "currency", "fair_value", "fair_value_basis", "fair_value_mos_pct", "weighted_iv", "weighted_mos_pct",
    "zero_growth_oe_value", "epv_per_share", "discount_rate", "discount_rate_basis", "implied_return_pct", "data_gate", "scenarios", "method",
    "bridge", "treasury", "net_debt_used", "rate_build", "reverse_dcf", "sensitivity_base", "reinvestment", "warnings", "ads_ratio");

  const sens = isObj(d.sensitivity_base) ? d.sensitivity_base : null;
  const sensCols = sens ? Object.keys(Object.values(sens).find(isObj) ?? {}) : [];
  const bridge = isObj(d.bridge) ? d.bridge : null;
  const rb = isObj(d.rate_build) ? d.rate_build : null;
  const rbRisk = rb && isObj(rb.risk) ? rb.risk : null;

  return (
    <div className="space-y-4">
      <StatGrid>
        <Stat label={<Label k="fair_value" lang={lang} />} value={fv != null ? `${fmtPlain(fv, 2)} ${c}` : "—"} sub={String(d.fair_value_basis ?? "")} />
        <Stat label={<Label k="price" lang={lang} />} value={price != null ? `${fmtPlain(price, 2)} ${c}` : "—"} sub={t(lang, "in the valuation currency", "按估值货币")} />
        <Stat label={<Label k="fair_value_mos_pct" lang={lang} />} value={mos != null ? `${fmtPlain(mos, 1)}%` : "—"} tone={mos == null ? undefined : mos >= 25 ? "good" : mos < 0 ? "bad" : "warn"}
          sub={t(lang, "(FV − price) ÷ FV", "（公允价值 − 股价）÷ 公允价值")} />
        <Stat label={<Label k="implied_return_pct" lang={lang} />} value={ir != null ? `${fmtPlain(ir, 2)}%` : "—"}
          tone={ir != null && r != null ? (ir >= r * 100 ? "good" : "bad") : undefined}
          sub={r != null ? `${t(lang, "vs required r", "对比要求回报 r")} ${fmtPlain(r * 100, 2)}%${d.discount_rate_basis ? ` · ${d.discount_rate_basis}` : ""}` : undefined} />
        <Stat label={<Label k="zero_growth_oe_value" lang={lang} />} value={zg != null ? `${fmtPlain(zg, 2)} ${c}` : "—"}
          sub={zg && price != null ? `${t(lang, "price ÷ zero-growth", "股价 ÷ 零增长价值")} = ${fmtPlain(price / zg, 2)}×` : undefined} />
        {isNum(d.weighted_iv) && <Stat label={<Label k="weighted_iv" lang={lang} />} value={`${fmtPlain(d.weighted_iv, 2)} ${c}`} sub={isNum(d.weighted_mos_pct) ? `MoS ${fmtPlain(d.weighted_mos_pct, 1)}%` : undefined} />}
        {isNum(d.epv_per_share) && <Stat label={<Label k="epv_per_share" lang={lang} />} value={`${fmtPlain(d.epv_per_share, 2)} ${c}`} />}
        {gate && <Stat label={<Label k="data_gate" lang={lang} />} value={<Badge text={String(gate.status ?? "?")} />} sub={String(gate.file ?? "")} />}
      </StatGrid>
      {typeof d.method === "string" && <Prose>{t(lang, "Method: ", "方法：")}{d.method}</Prose>}

      {scen.length > 0 && (
        <Section title={<Label k="scenarios" lang={lang} />} sub={t(lang, "value per share by scenario", "各情景每股价值")}>
          <HBarChart
            bars={scen.map((s) => ({ label: `${s.name ?? "?"}${isNum(s.p) ? ` (p ${fmtPlain(s.p * 100, 0)}%)` : ""}`, value: isNum(s.value_per_share) ? s.value_per_share : null, strong: s.name === "Base" }))}
            refs={[
              ...(price != null ? [{ label: t(lang, "price", "股价"), value: price, color: "var(--color-terracotta)", dashed: true }] : []),
              ...(fv != null ? [{ label: "FV", value: fv, color: "var(--color-ink)" }] : []),
            ]}
          />
          <DataTable
            lang={lang}
            rows={scen.map((s) => {
              const { per_share_bridge, oe_factor_reason, ...rest } = s;
              return { ...rest, ...(isObj(per_share_bridge) ? per_share_bridge : {}), ...(oe_factor_reason ? { oe_factor_reason } : {}) };
            })}
            highlight={(row) => row.name === "Base"}
          />
        </Section>
      )}

      {(bridge || isObj(d.treasury)) && (
        <Section title={<Label k="bridge" lang={lang} />} sub={t(lang, "from operations to equity value", "从经营价值到股权价值")}>
          {isObj(d.treasury) && <KVGrid obj={d.treasury} lang={lang} />}
          {isNum(d.net_debt_used) && <div className="text-[12px]"><Label k="net_debt_used" lang={lang} />: <ScalarText k="net_debt_used" v={d.net_debt_used} /></div>}
          {bridge && Array.isArray(bridge.items) && <DataTable rows={bridge.items.filter(isObj) as Obj[]} lang={lang} />}
          {bridge && "total" in bridge && <div className="text-[12px] text-right"><Label k="total" lang={lang} />: <ScalarText k="total" v={bridge.total} /></div>}
          {bridge && <OtherFields data={bridge} used={["items", "total"]} lang={lang} />}
        </Section>
      )}

      {rb && (
        <Section title={<Label k="rate_build" lang={lang} />} sub={r != null ? `r = ${fmtPlain(r * 100, 2)}%` : undefined}>
          <div className="flex flex-wrap items-center gap-2 font-mono text-[12px]">
            {isNum(rb.currency_base) && <span className="px-2 py-1 border border-rule bg-vellum">{t(lang, "base", "基准")} {fmtPlain(rb.currency_base * 100, 2)}%</span>}
            {rbRisk && Object.entries(rbRisk).filter(([k, v]) => isNum(v) && k !== "total_pts").map(([k, v]) => (
              <span key={k} className="px-2 py-1 border border-rule bg-vellum">+ {fieldLabel(k, lang)} {fmtPlain(v as number, 2)}</span>
            ))}
            {r != null && <span className="px-2 py-1 border border-ink bg-ink text-paper">= {fmtPlain(r * 100, 2)}%</span>}
          </div>
          <KVGrid obj={rb} lang={lang} />
        </Section>
      )}

      {isObj(d.reverse_dcf) && (
        <Section title={<Label k="reverse_dcf" lang={lang} />} sub={t(lang, "growth the current price implies", "当前股价隐含的增长")}>
          <KVGrid obj={d.reverse_dcf} lang={lang} />
        </Section>
      )}

      {sens && (
        <Section title={<Label k="sensitivity_base" lang={lang} />} sub={t(lang, "rows: discount rate · columns: growth · green ≥ price", "行：折现率 · 列：增长 · 绿色 ≥ 股价")}>
          <div className="overflow-x-auto border border-rule rounded-[2px]">
            <table className="text-[12px] border-collapse">
              <thead className="bg-paper-deep/60"><tr><th className="px-2.5 py-1.5 border-b border-rule" />{sensCols.map((cc) => <th key={cc} className="px-2.5 py-1.5 border-b border-rule font-mono font-normal text-[10.5px] text-ink-fade">{cc}</th>)}</tr></thead>
              <tbody>
                {Object.entries(sens).map(([rk, row]) => (
                  <tr key={rk}>
                    <th className="px-2.5 py-1.5 border-b border-rule-light font-mono font-normal text-[10.5px] text-ink-fade text-left whitespace-nowrap">{rk}</th>
                    {sensCols.map((cc) => {
                      const v = isObj(row) ? row[cc] : null;
                      const tone = isNum(v) && price != null ? (v >= price ? "bg-sage/15" : "bg-terracotta/10") : "";
                      return <td key={cc} className={`px-2.5 py-1.5 border-b border-rule-light text-right font-mono tabular-nums ${tone}`}>{isNum(v) ? fmtPlain(v, 2) : "—"}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      {isObj(d.reinvestment) && <Section title={<Label k="reinvestment" lang={lang} />} open={false}><KVGrid obj={d.reinvestment} lang={lang} /></Section>}
      {gate && <Section title={<Label k="data_gate" lang={lang} />} open={false}><KVGrid obj={gate} lang={lang} /></Section>}
      {Array.isArray(d.warnings) && d.warnings.length > 0 && <Section title={<Label k="warnings" lang={lang} />}><Smart value={d.warnings} lang={lang} /></Section>}
      <OtherFields data={d} used={used} lang={lang} />
    </div>
  );
}

function DcfInputView({ d, lang }: { d: Obj; lang: Lang }) {
  const scen = Array.isArray(d.scenarios) ? (d.scenarios.filter(isObj) as Obj[]) : [];
  const tr = isObj(d.treasury) ? d.treasury : null;
  const debtList = tr && Array.isArray(tr.debt) ? tr.debt.filter(isNum) : [];
  const used = ["ticker", "validation", "owner_earnings", "price", "currency", "diluted_shares", "scenarios", "bridge", "treasury", "reinvestment", "risk", "epv", "discount_rate", "discount_rate_reason"];
  return (
    <div className="space-y-4">
      <StatGrid>
        <Stat label={<Label k="owner_earnings" lang={lang} />} value={isNum(d.owner_earnings) ? fmtPlain(d.owner_earnings) : "—"} sub={t(lang, "reporting currency, file unit", "报告货币，文件单位")} />
        <Stat label={<Label k="price" lang={lang} />} value={isNum(d.price) ? `${fmtPlain(d.price, 2)} ${cur(d)}` : "—"} />
        <Stat label={<Label k="diluted_shares" lang={lang} />} value={isNum(d.diluted_shares) ? fmtPlain(d.diluted_shares) : "—"} />
        {isNum(d.discount_rate) && <Stat label={<Label k="discount_rate" lang={lang} />} value={`${fmtPlain(d.discount_rate * 100, 2)}%`} sub={String(d.discount_rate_reason ?? "")} />}
        {typeof d.validation === "string" && <Stat label={<Label k="validation" lang={lang} />} value={<span className="text-[13px] font-mono break-all">{d.validation}</span>} />}
      </StatGrid>
      {scen.length > 0 && (
        <Section title={<Label k="scenarios" lang={lang} />}>
          <DataTable rows={scen} lang={lang} highlight={(row) => row.name === "Base"} />
        </Section>
      )}
      {Array.isArray(d.bridge) && <Section title={<Label k="bridge" lang={lang} />}><DataTable rows={d.bridge.filter(isObj) as Obj[]} lang={lang} /></Section>}
      {tr && (
        <Section title={<Label k="treasury" lang={lang} />} sub={debtList.length ? `${t(lang, "debt lines sum", "债务合计")} ${fmtPlain(debtList.reduce((a, b) => a + b, 0))}` : undefined}>
          <KVGrid obj={tr} lang={lang} />
        </Section>
      )}
      {isObj(d.reinvestment) && <Section title={<Label k="reinvestment" lang={lang} />}><KVGrid obj={d.reinvestment} lang={lang} /></Section>}
      {isObj(d.risk) && <Section title={<Label k="risk" lang={lang} />}><KVGrid obj={d.risk} lang={lang} /></Section>}
      {isObj(d.epv) && <Section title={<Label k="epv" lang={lang} />}><KVGrid obj={d.epv} lang={lang} /></Section>}
      <OtherFields data={d} used={used} lang={lang} />
    </div>
  );
}

const CHECK_ORDER = ["CONFLICT", "GAP", "FLAG", "NOTE", "PASS", "SKIP"];

function ValidationView({ d, lang }: { d: Obj; lang: Lang }) {
  const [filter, setFilter] = useState<string | null>(null);
  const checks = Array.isArray(d.checks) ? (d.checks.filter(isObj) as Obj[]) : [];
  const summary = isObj(d.summary) ? d.summary : {};
  const total = Object.values(summary).reduce<number>((a, v) => a + (isNum(v) ? v : 0), 0) || 1;
  const shown = filter ? checks.filter((c) => c.status === filter) : checks;
  const used = ["ticker", "stage", "status", "summary", "consequences", "conflicts", "gaps", "derived", "checks", "inputs_file", "inputs_sha256"];
  const tone: Record<string, string> = { PASS: "var(--color-sage)", NOTE: "var(--color-sky)", FLAG: "var(--color-ochre)", SKIP: "var(--color-rule)", GAP: "var(--color-terracotta)", CONFLICT: "var(--color-blush)" };
  const sumKeys = [...CHECK_ORDER.filter((k) => k in summary), ...Object.keys(summary).filter((k) => !CHECK_ORDER.includes(k))];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Badge text={String(d.status ?? "?")} />
        <span className="font-mono text-[11px] text-ink-fade">{t(lang, "stage", "阶段")}: {String(d.stage ?? "—")}</span>
        {typeof d.inputs_file === "string" && <span className="font-mono text-[11px] text-ink-mute">{t(lang, "checks", "校验对象")}: {d.inputs_file}</span>}
      </div>
      <div className="space-y-2">
        <div className="flex h-3 w-full max-w-2xl overflow-hidden rounded-[1px] border border-rule">
          {sumKeys.map((k) => (isNum(summary[k]) && (summary[k] as number) > 0 ? (
            <div key={k} title={`${k} ${summary[k]}`} style={{ width: `${((summary[k] as number) / total) * 100}%`, background: tone[k] ?? "var(--color-ink-mute)" }} />
          ) : null))}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={() => setFilter(null)} className={`h-6 px-2 border rounded-[1px] font-mono text-[10px] uppercase tracking-[0.12em] ${filter == null ? "border-ink bg-ink text-paper" : "border-rule text-ink-fade hover:border-ink"}`}>
            {t(lang, "All", "全部")} {checks.length}
          </button>
          {sumKeys.map((k) => (
            <button key={k} type="button" onClick={() => setFilter(filter === k ? null : k)} className={`h-6 px-2 border rounded-[1px] font-mono text-[10px] uppercase tracking-[0.12em] ${filter === k ? "border-ink bg-ink text-paper" : "border-rule text-ink-fade hover:border-ink"}`}>
              {k} {String(summary[k])}
            </button>
          ))}
        </div>
      </div>
      {isObj(d.consequences) && (
        <Section title={<Label k="consequences" lang={lang} />} sub={t(lang, "what the data status does to the verdict", "数据状态对结论的影响")}><KVGrid obj={d.consequences} lang={lang} /></Section>
      )}
      {(["gaps", "conflicts"] as const).map((k) => (Array.isArray(d[k]) && (d[k] as unknown[]).length > 0 ? (
        <Section key={k} title={<Label k={k} lang={lang} />}><Smart value={d[k]} lang={lang} /></Section>
      ) : null))}
      <Section title={<Label k="checks" lang={lang} />} sub={filter ?? undefined}>
        <div className="border border-rule rounded-[2px] divide-y divide-rule-light">
          {shown.map((c, i) => (
            <div key={i} className="grid grid-cols-[6.5rem_4.5rem_1fr] gap-3 px-3 py-2 text-[12px] items-start">
              <code className="font-mono text-[11px] text-ink break-all">{String(c.id ?? "")}</code>
              <Badge text={String(c.status ?? "")} />
              <div className="min-w-0">
                {c.affects != null && <div className="text-[10.5px] font-mono uppercase tracking-[0.08em] text-ink-mute">{String(c.affects)}</div>}
                <div className="text-ink-soft leading-snug break-words">{String(c.detail ?? "")}</div>
                {Object.keys(c).filter((k) => !["id", "status", "affects", "detail"].includes(k)).length > 0 && (
                  <KVGrid obj={c} keys={Object.keys(c).filter((k) => !["id", "status", "affects", "detail"].includes(k))} lang={lang} />
                )}
              </div>
            </div>
          ))}
        </div>
      </Section>
      {isObj(d.derived) && (
        <Section title={<Label k="derived" lang={lang} />} sub={t(lang, "figures the validator computed and handed on", "校验器计算并传递的数据")}>
          <KVGrid obj={d.derived} lang={lang} />
        </Section>
      )}
      <OtherFields data={d} used={used} lang={lang} />
    </div>
  );
}

function InputsView({ d, lang }: { d: Obj; lang: Lang }) {
  const meta = isObj(d.meta) ? d.meta : {};
  const price = isObj(d.price) ? d.price : null;
  const st = isObj(d.statements) ? d.statements : null;
  const years = st && Array.isArray(st.years) ? (st.years.filter(isObj) as Obj[]) : [];
  const yt = years.length ? transposeRecords(years, "fy") : null;
  const ytdPair = st ? (["ytd_prior", "ytd"] as const).map((k) => st[k]).filter(isObj) as Obj[] : [];
  const ytdT = ytdPair.length ? transposeRecords(ytdPair, "label") : null;
  const oe = isObj(d.owner_earnings) ? d.owner_earnings : null;
  const prov = isObj(d.provenance) ? d.provenance : null;
  const notes = isObj(d.notes) ? d.notes : null;
  const used = ["meta", "price", "statements", "owner_earnings", "provenance", "notes", "sources", "shares", "treasury", "fx", "stakes"];
  const unit = [meta.currency, meta.unit].filter(Boolean).join(" · ");
  return (
    <div className="space-y-4">
      <StatGrid>
        <Stat label={<Label k="ticker" lang={lang} />} value={String(meta.ticker ?? "—")} sub={[meta.listing, meta.accounting_standard].filter(Boolean).join(" · ")} />
        <Stat label={<Label k="analysis_date" lang={lang} />} value={String(meta.analysis_date ?? "—")} sub={unit ? `${t(lang, "figures in", "数据单位")} ${unit}` : undefined} />
        {price && <Stat label={<Label k="price" lang={lang} />} value={`${fmtScalar("value", price.value)} ${price.currency ?? ""}`} sub={String(price.date ?? "")} />}
        {isNum(meta.moat_score) && <Stat label={<Label k="moat_score" lang={lang} />} value={`${meta.moat_score}/30`} sub={isNum(meta.moat_score_files_only) ? `${t(lang, "files only", "仅文件")} ${meta.moat_score_files_only}` : undefined} />}
        {isNum(meta.eq_score) && <Stat label={<Label k="eq_score" lang={lang} />} value={`${meta.eq_score}/40`} tone={meta.eq_gate_fired ? "bad" : undefined} sub={meta.eq_gate_fired ? t(lang, "gate fired", "闸门已触发") : undefined} />}
        {oe && isNum(oe.value) && <Stat label={<Label k="owner_earnings" lang={lang} />} value={fmtPlain(oe.value)} sub={`${t(lang, "method", "方法")}: ${String(oe.method ?? "—")}`} />}
      </StatGrid>
      <Section title={<Label k="meta" lang={lang} />} open={false}><KVGrid obj={meta} lang={lang} /></Section>
      {yt && (
        <Section title={<Label k="statements" lang={lang} />} sub={`${years.length} ${t(lang, "years", "年")} · ${unit}`}>
          <YearTable periods={yt.periods} rows={yt.rows} lang={lang} />
        </Section>
      )}
      {ytdT && (
        <Section title={t(lang, "Interim vs prior interim", "中期对比上年同期")}>
          <YearTable periods={ytdT.periods} rows={ytdT.rows} lang={lang} />
        </Section>
      )}
      {st && <OtherFields data={st} used={["years", "ytd", "ytd_prior"]} lang={lang} />}
      {oe && (
        <Section title={<Label k="owner_earnings" lang={lang} />}>
          {isObj(oe.components) && (() => {
            const recs = Object.entries(oe.components).map(([fy, v]) => ({ fy, ...(isObj(v) ? v : { value: v }) }));
            const tt = transposeRecords(recs, "fy");
            return <YearTable periods={tt.periods} rows={tt.rows} lang={lang} />;
          })()}
          <KVGrid obj={oe} keys={Object.keys(oe).filter((k) => k !== "components")} lang={lang} />
        </Section>
      )}
      {price && <Section title={<Label k="price" lang={lang} />}><KVGrid obj={price} lang={lang} /></Section>}
      {isObj(d.shares) && <Section title={<Label k="shares" lang={lang} />}><KVGrid obj={d.shares} lang={lang} /></Section>}
      {isObj(d.treasury) && (
        <Section title={<Label k="treasury" lang={lang} />} sub={String(d.treasury.as_of ?? "")}>
          <KVGrid obj={d.treasury} lang={lang} />
        </Section>
      )}
      {Array.isArray(d.fx) && d.fx.length > 0 && <Section title={<Label k="fx" lang={lang} />}><Smart value={d.fx} lang={lang} /></Section>}
      {Array.isArray(d.stakes) && <Section title={<Label k="stakes" lang={lang} />} open={d.stakes.length > 0}><Smart value={d.stakes} lang={lang} /></Section>}
      {Array.isArray(d.sources) && <Section title={<Label k="sources" lang={lang} />}><Smart value={d.sources} lang={lang} /></Section>}
      {notes && (
        <Section title={<Label k="notes" lang={lang} />} open={false}>
          <dl className="space-y-2">
            {Object.entries(notes).map(([k, v]) => (
              <div key={k}><dt className="font-mono text-[10.5px] text-ink">{k}</dt><dd className="text-[12px] text-ink-soft leading-snug">{isScalar(v) ? String(v ?? "") : <Smart value={v} lang={lang} />}</dd></div>
            ))}
          </dl>
        </Section>
      )}
      {prov && (
        <Section title={<Label k="provenance" lang={lang} />} sub={`${Object.keys(prov).length} ${t(lang, "fields traced to a filing", "个字段可追溯到原始文件")}`} open={false}>
          <DataTable
            lang={lang}
            rows={Object.entries(prov).map(([field, v]) => {
              if (!isObj(v)) return { field, value: v };
              const { verified, ...rest } = v;
              return { field, ...rest, ...(isObj(verified) ? verified : {}) };
            })}
          />
        </Section>
      )}
      <OtherFields data={d} used={used} lang={lang} />
    </div>
  );
}

const RI_ENGINE_KEYS = ["ticker", "method", "inputs", "value_per_share", "split", "implied_pb", "mos_pct", "justified_pb", "fade_ladder", "fade_ladder_spread_pct", "warnings"];

function RiEngineBlock({ e, lang, price, showOther = true }: { e: Obj; lang: Lang; price: number | null; showOther?: boolean }) {
  const inputs = isObj(e.inputs) ? e.inputs : {};
  const split = isObj(e.split) ? e.split : null;
  const ladder = Array.isArray(e.fade_ladder) ? (e.fade_ladder.filter(isObj) as Obj[]) : [];
  const jp = isObj(e.justified_pb) ? e.justified_pb : null;
  const houseIdx = ladder.findIndex((r) => r.vs_house_pct === 0);
  const total = split ? ["book", "fade_period_residual_income", "terminal"].reduce((a, k) => a + (isNum(split[k]) ? Math.max(split[k] as number, 0) : 0), 0) : 0;
  return (
    <div className="space-y-3">
      <StatGrid>
        <Stat label={<Label k="value_per_share" lang={lang} />} value={isNum(e.value_per_share) ? fmtPlain(e.value_per_share, 2) : "—"} />
        {isNum(e.mos_pct) && <Stat label={<Label k="mos_pct" lang={lang} />} value={`${fmtPlain(e.mos_pct, 1)}%`} tone={e.mos_pct >= 25 ? "good" : e.mos_pct < 0 ? "bad" : "warn"} />}
        {isNum(e.implied_pb) && <Stat label={<Label k="implied_pb" lang={lang} />} value={`${fmtPlain(e.implied_pb, 2)}×`} />}
        {jp && <Stat label={<Label k="justified_pb" lang={lang} />} value={<span className="flex items-center gap-2">{isNum(jp.multiple) ? `${fmtPlain(jp.multiple, 2)}×` : "—"} <Badge text={String(jp.status ?? "")} /></span>} sub={String(jp.note ?? jp.reason ?? "")} />}
      </StatGrid>
      <KVGrid obj={inputs} lang={lang} />
      {split && total > 0 && (
        <div className="space-y-1">
          <div className="font-mono text-[10px] tracking-[0.12em] uppercase text-ink-mute"><Label k="split" lang={lang} /></div>
          <div className="flex h-4 w-full max-w-2xl overflow-hidden border border-rule rounded-[1px]">
            {[["book", "var(--color-sky)"], ["fade_period_residual_income", "var(--color-sage)"], ["terminal", "var(--color-ochre)"]].map(([k, col]) => (
              isNum(split[k]) && (split[k] as number) > 0 ? <div key={k} title={`${fieldLabel(k, lang)} ${split[k]}`} style={{ width: `${((split[k] as number) / total) * 100}%`, background: col }} /> : null
            ))}
          </div>
          <div className="flex flex-wrap gap-3 text-[11px] text-ink-fade">
            {Object.entries(split).map(([k, v]) => <span key={k}>{fieldLabel(k, lang)}: <ScalarText k={k} v={v} /></span>)}
          </div>
        </div>
      )}
      {ladder.length > 0 && (
        <div className="space-y-2">
          <div className="font-mono text-[10px] tracking-[0.12em] uppercase text-ink-mute"><Label k="fade_ladder" lang={lang} />{isNum(e.fade_ladder_spread_pct) && ` · ${t(lang, "spread", "离散度")} ${fmtPlain(e.fade_ladder_spread_pct, 1)}%`}</div>
          <HBarChart
            bars={ladder.map((r, i) => ({
              label: `${r.fade_years}${typeof r.fade_years === "number" ? t(lang, "y", "年") : ""} → ${isNum(r.terminal_roe) ? fmtPlain(r.terminal_roe * 100, 1) + "%" : "?"}`,
              value: isNum(r.value_per_share) ? r.value_per_share : null,
              strong: i === houseIdx,
            }))}
            refs={price != null ? [{ label: t(lang, "price", "股价"), value: price, color: "var(--color-terracotta)", dashed: true }] : []}
          />
          <DataTable rows={ladder} lang={lang} highlight={(_, i) => i === houseIdx} />
        </div>
      )}
      {Array.isArray(e.warnings) && e.warnings.length > 0 && <Smart value={e.warnings} lang={lang} />}
      {showOther && <OtherFields data={e} used={RI_ENGINE_KEYS} lang={lang} />}
    </div>
  );
}

function RiOutputView({ d, lang }: { d: Obj; lang: Lang }) {
  // Three shapes seen: the engine object itself, { …summary, ri_output: engine }, or { base: engine, bear: engine, … }.
  const engines: [string, Obj][] = [];
  const self = isRiEngine(d);
  if (self) engines.push(["", d]);
  for (const [k, v] of Object.entries(d)) if (isRiEngine(v)) engines.push([k, v as Obj]);
  const engineKeys = engines.map(([k]) => k).filter(Boolean);
  const priceRaw = d.price_hkd ?? d.price;
  const price = isNum(priceRaw) ? priceRaw : null;
  const enginePrice = isNum(d.price) ? d.price : null;
  const fvKey = ["fair_value", "fair_value_hkd", "probability_weighted_hkd"].find((k) => isNum(d[k]));
  const mosKey = ["mos_pct_hkd", "mos_pct"].find((k) => isNum(d[k]));
  const summaryUsed = [...engineKeys, "ticker", "date", "method", "data_status", "fair_value", "fair_value_hkd", "price", "price_hkd", "mos_pct", "mos_pct_hkd",
    "implied_return_pct", "required_mos_pct", "step_table", "scenarios", "cross_checks", "entry", ...(self ? RI_ENGINE_KEYS : [])];
  return (
    <div className="space-y-4">
      {(fvKey || d.data_status != null) && (
        <StatGrid>
          {fvKey && <Stat label={<Label k={fvKey} lang={lang} />} value={fmtPlain(d[fvKey] as number, 2)} sub={String(d.fair_value_basis ?? "")} />}
          {price != null && <Stat label={<Label k={d.price_hkd != null ? "price_hkd" : "price"} lang={lang} />} value={fmtPlain(price, 2)} />}
          {mosKey && <Stat label={<Label k={mosKey} lang={lang} />} value={`${fmtPlain(d[mosKey] as number, 1)}%`} tone={(d[mosKey] as number) >= (isNum(d.required_mos_pct) ? d.required_mos_pct : 25) ? "good" : "warn"}
            sub={isNum(d.required_mos_pct) ? `${t(lang, "required", "要求")} ${d.required_mos_pct}%` : undefined} />}
          {isNum(d.implied_return_pct) && <Stat label={<Label k="implied_return_pct" lang={lang} />} value={`${fmtPlain(d.implied_return_pct, 2)}%`} sub={String(d.implied_return_basis ?? "")} />}
          {typeof d.data_status === "string" && <Stat label={<Label k="data_status" lang={lang} />} value={<Badge text={d.data_status} />} />}
        </StatGrid>
      )}
      {!self && typeof d.method === "string" && <Prose>{t(lang, "Method: ", "方法：")}{d.method}</Prose>}
      {isObj(d.scenarios) && (
        <Section title={<Label k="scenarios" lang={lang} />}>
          {Object.values(d.scenarios).every(isNum) ? (
            <HBarChart bars={Object.entries(d.scenarios).map(([k, v]) => ({ label: k, value: v as number, strong: /base/i.test(k) }))}
              refs={price != null ? [{ label: t(lang, "price", "股价"), value: price, color: "var(--color-terracotta)", dashed: true }] : []} />
          ) : null}
          <Smart value={d.scenarios} lang={lang} />
        </Section>
      )}
      {(Array.isArray(d.step_table) || isObj(d.step_table)) && (
        <Section title={<Label k="step_table" lang={lang} />}>
          <Smart value={Array.isArray(d.step_table) && d.step_table.every(Array.isArray)
            ? (d.step_table as unknown[][]).map((a) => ({ step: a[0], value: a[1], delta: a[2] }))
            : d.step_table} lang={lang} />
        </Section>
      )}
      {isObj(d.cross_checks) && <Section title={<Label k="cross_checks" lang={lang} />}><KVGrid obj={d.cross_checks} lang={lang} /></Section>}
      {isObj(d.entry) && <Section title={<Label k="entry" lang={lang} />}><KVGrid obj={d.entry} lang={lang} /></Section>}
      {engines.map(([k, e]) => (
        <Section key={k || "engine"} title={k ? <Label k={k} lang={lang} /> : t(lang, "Residual-income engine", "剩余收益引擎")} sub={String(e.method ?? "")}>
          <RiEngineBlock e={e} lang={lang} price={k ? enginePrice : null} showOther={!!k} />
        </Section>
      ))}
      {<OtherFields data={d} used={summaryUsed} lang={lang} />}
    </div>
  );
}

function RiInputView({ d, lang }: { d: Obj; lang: Lang }) {
  return (
    <div className="space-y-4">
      <StatGrid>
        {(["bvps", "roe", "payout", "r", "fade_years", "terminal_growth"] as const).filter((k) => k in d).map((k) => (
          <Stat key={k} label={<Label k={k} lang={lang} />} value={fmtScalar(k, d[k])} />
        ))}
      </StatGrid>
      <Section title={t(lang, "All assumptions with their basis", "全部假设及依据")}><KVGrid obj={d} lang={lang} /></Section>
    </div>
  );
}

function LedgerView({ d, lang }: { d: Obj; lang: Lang }) {
  const scores = isObj(d.scores) ? d.scores : {};
  const used = ["ticker", "status", "r", "window", "mode", "scores", "composite_25", "runnable_dims", "data_gaps", "warnings", "valuation_hooks", "dimension_notes"];
  return (
    <div className="space-y-4">
      <StatGrid>
        <Stat label={<Label k="status" lang={lang} />} value={<Badge text={String(d.status ?? "?")} />} sub={`${t(lang, "window", "窗口")} ${String(d.window ?? "—")} · ${t(lang, "mode", "模式")} ${String(d.mode ?? "—")}`} />
        <Stat label={<Label k="composite_25" lang={lang} />} value={isNum(d.composite_25) ? `${d.composite_25}/25` : "—"} />
        <Stat label={<Label k="runnable_dims" lang={lang} />} value={isNum(d.runnable_dims) ? `${d.runnable_dims}/5` : "—"} />
        {isNum(d.r) && <Stat label={<Label k="r" lang={lang} />} value={`${fmtPlain(d.r * 100, 2)}%`} />}
      </StatGrid>
      <Section title={<Label k="scores" lang={lang} />} sub={t(lang, "each dimension out of 5; blank = not runnable", "各维度满分 5；空白 = 无法评分")}>
        <div className="space-y-1.5 max-w-xl">
          {Object.entries(scores).map(([k, v]) => (
            <div key={k} className="grid grid-cols-[13rem_1fr_2.5rem] items-center gap-2 text-[12px]">
              <Label k={k} lang={lang} className="text-ink-fade" />
              <div className="h-2.5 bg-paper-deep border border-rule-light rounded-[1px] overflow-hidden">
                {isNum(v) && <div className="h-full bg-sage" style={{ width: `${(v / 5) * 100}%` }} />}
              </div>
              <span className="font-mono text-right">{isNum(v) ? v : "—"}</span>
            </div>
          ))}
        </div>
      </Section>
      {Array.isArray(d.data_gaps) && d.data_gaps.length > 0 && <Section title={<Label k="data_gaps" lang={lang} />}><Smart value={d.data_gaps} lang={lang} /></Section>}
      {Array.isArray(d.warnings) && d.warnings.length > 0 && <Section title={<Label k="warnings" lang={lang} />}><Smart value={d.warnings} lang={lang} /></Section>}
      {isObj(d.valuation_hooks) && <Section title={<Label k="valuation_hooks" lang={lang} />}><KVGrid obj={d.valuation_hooks} lang={lang} /></Section>}
      {isObj(d.dimension_notes) && <Section title={<Label k="dimension_notes" lang={lang} />} open={false}><KVGrid obj={d.dimension_notes} lang={lang} /></Section>}
      <OtherFields data={d} used={used} lang={lang} />
    </div>
  );
}

function LedgerInputView({ d, lang }: { d: Obj; lang: Lang }) {
  const years = Array.isArray(d.years) ? d.years.map(String) : [];
  const annual = isObj(d.annual) ? d.annual : {};
  const seriesKeys = Object.keys(annual).filter((k) => Array.isArray(annual[k]));
  const scalarKeys = Object.keys(annual).filter((k) => !Array.isArray(annual[k]));
  return (
    <div className="space-y-4">
      <Section title={<Label k="annual" lang={lang} />} sub={years.join(" · ")}>
        <YearTable periods={years} rows={seriesKeys.map((k) => ({ key: k, values: annual[k] as unknown[] }))} lang={lang} />
        {scalarKeys.length > 0 && <KVGrid obj={annual} keys={scalarKeys} lang={lang} />}
      </Section>
      <OtherFields data={d} used={["annual", "years"]} lang={lang} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export function ValuationView({ data, kind: kindIn, title }: { data: unknown; kind?: ValuationKind | null; title?: string }) {
  const [lang, setLang] = useLanguage();
  const kind = kindIn ?? detectValuation(data, title);
  if (!isObj(data)) return <Smart value={data} lang={lang} />;
  const ticker = String((isObj(data.meta) ? data.meta.ticker : null) ?? data.ticker ?? "");
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-baseline gap-2 flex-wrap">
          <span className="font-serif-display text-[18px] text-ink">{kind ? KIND_LABEL[kind][lang] : t(lang, "Data", "数据")}</span>
          {ticker && <span className="font-mono text-[11px] text-ink-fade">{ticker}</span>}
        </div>
        <div className="flex items-center rounded-[1px] border border-rule">
          {(["en", "zh"] as const).map((l) => (
            <button key={l} type="button" onClick={() => setLang(l)}
              className={`h-7 px-2.5 font-mono text-[10px] tracking-[0.12em] ${lang === l ? "bg-ink text-paper" : "text-ink-fade hover:text-ink"}`}>
              {l === "en" ? "EN" : "中文"}
            </button>
          ))}
        </div>
      </div>
      {kind === "dcf_output" ? <DcfOutputView d={data} lang={lang} />
        : kind === "dcf" ? <DcfInputView d={data} lang={lang} />
        : kind === "validation" ? <ValidationView d={data} lang={lang} />
        : kind === "inputs" ? <InputsView d={data} lang={lang} />
        : kind === "ri_output" ? <RiOutputView d={data} lang={lang} />
        : kind === "ri_input" ? <RiInputView d={data} lang={lang} />
        : kind === "ledger" ? <LedgerView d={data} lang={lang} />
        : kind === "ledger_input" ? <LedgerInputView d={data} lang={lang} />
        : <KVGrid obj={data} lang={lang} />}
    </div>
  );
}
