"use client";

// A strip of the other files in the same folio that share this file's ticker
// (names like report_1378_2026-12-20.md, inputs_1378_2026-12-29.json). Lets a
// report jump to its data files and a data file jump to its siblings. Files
// from the same date as the current one are listed first.

import { useEffect, useMemo, useState } from "react";
import { Database, FileText } from "lucide-react";
import { getLibraryNotebookFiles, type LibraryFile } from "@/lib/api";
import { fileTypeTag, tickerDateOf } from "@/lib/valuation-json";

function nameOf(f: LibraryFile): string {
  return f.original_name || `${f.title}${f.file_ext ?? ""}`;
}

export function RelatedDataBar({
  notebookId,
  currentName,
  currentFileId,
  onOpen,
  include = "json",
}: {
  notebookId: string | null;
  /** Title or file name of the file being viewed. */
  currentName: string;
  currentFileId: string;
  onOpen: (file: LibraryFile) => void;
  /** Which siblings to list: data files only, or data files plus reports. */
  include?: "json" | "all";
}) {
  const [files, setFiles] = useState<LibraryFile[] | null>(null);
  const key = tickerDateOf(currentName);

  useEffect(() => {
    if (!notebookId || !key) return;
    let cancelled = false;
    getLibraryNotebookFiles(notebookId)
      .then((fs) => { if (!cancelled) setFiles(fs); })
      .catch(() => { if (!cancelled) setFiles([]); });
    return () => { cancelled = true; };
  }, [notebookId, key?.ticker]); // eslint-disable-line react-hooks/exhaustive-deps

  const related = useMemo(() => {
    if (!files || !key) return [];
    return files
      .filter((f) => f.id !== currentFileId)
      .map((f) => ({ f, td: tickerDateOf(nameOf(f)), ext: (f.file_ext ?? "").toLowerCase() }))
      .filter(({ td, ext }) => td && td.ticker === key.ticker && (include === "all" ? [".json", ".md"].includes(ext) : ext === ".json"))
      .sort((a, b) => {
        const sa = a.td!.date === key.date ? 0 : 1;
        const sb = b.td!.date === key.date ? 0 : 1;
        if (sa !== sb) return sa - sb;
        if (a.td!.date !== b.td!.date) return a.td!.date < b.td!.date ? 1 : -1;
        return nameOf(a.f).localeCompare(nameOf(b.f));
      });
  }, [files, key, currentFileId, include]);

  if (!notebookId || !key || related.length === 0) return null;

  return (
    <div className="flex items-center gap-1.5 px-6 py-2 border-b border-rule shrink-0 overflow-x-auto bg-paper-light/60">
      <span className="font-mono text-[9.5px] tracking-[0.16em] uppercase text-ink-mute shrink-0 mr-1">{key.ticker} ·</span>
      {related.map(({ f, td, ext }) => (
        <button
          key={f.id}
          type="button"
          onClick={() => onOpen(f)}
          title={nameOf(f)}
          className={`shrink-0 inline-flex items-center gap-1 h-6 px-2 rounded-[1px] border font-mono text-[10px] tracking-[0.06em] transition-colors ${
            td!.date === key.date ? "border-ink/60 text-ink hover:bg-paper-deep" : "border-rule text-ink-fade hover:border-ink hover:text-ink"
          }`}
        >
          {ext === ".json" ? <Database className="h-3 w-3" /> : <FileText className="h-3 w-3" />}
          {fileTypeTag(nameOf(f).replace(/\.[a-z]+$/i, ""))}
          {td!.date !== key.date && <span className="text-ink-mute">{td!.date.slice(5)}</span>}
        </button>
      ))}
    </div>
  );
}
