// Empty string → relative URL → Next.js rewrites proxy to the FastAPI backend.
// Set NEXT_PUBLIC_API_URL only if you need to override (e.g. staging).
const BASE = process.env.NEXT_PUBLIC_API_URL ?? "";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...init?.headers },
    ...init,
  });
  if (!res.ok) {
    const text = await res.text();
    // 503 carries a human-readable reason (e.g. "NotebookLM login expired …");
    // show that instead of the raw JSON envelope.
    if (res.status === 503) {
      try {
        const detail = (JSON.parse(text) as { detail?: unknown }).detail;
        if (typeof detail === "string") throw new Error(detail);
      } catch (e) {
        if (!(e instanceof SyntaxError)) throw e;
      }
    }
    throw new Error(`API ${res.status}: ${text}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

/** Result of a zip download: how many requested items were skipped server-side. */
export interface DownloadResult {
  skipped: number;
}

/** POST a (possibly empty) id list to a zip endpoint and save the response as a
 *  file. Omitting `ids` (or passing an empty array) downloads everything. The
 *  filename comes from the server's Content-Disposition; `X-Skipped-Count`
 *  reports items left out (e.g. unsaved Corpus artifacts). */
async function downloadZip(path: string, ids?: string[]): Promise<DownloadResult> {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(ids && ids.length ? { ids } : {}),
  });
  if (!res.ok) throw new Error(`API ${res.status}: ${await res.text()}`);

  const cd = res.headers.get("Content-Disposition") ?? "";
  const star = /filename\*=UTF-8''([^;]+)/i.exec(cd);
  const plain = /filename="([^"]+)"/i.exec(cd);
  const filename = star ? decodeURIComponent(star[1]) : plain ? plain[1] : "download.zip";
  const skipped = Number(res.headers.get("X-Skipped-Count") ?? "0") || 0;

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return { skipped };
}

/** Zip-download folio files. Omit `fileIds` to download the whole folio. */
export const downloadFolioFiles = (notebookId: string, fileIds?: string[]) =>
  downloadZip(`/api/library-notebooks/${notebookId}/files/download`, fileIds);

/** Zip-download free-form files. Omit `fileIds` to download them all. */
export const downloadFreeFormFiles = (fileIds?: string[]) =>
  downloadZip(`/api/free-forms/download`, fileIds);

/** Zip-download a notebook's saved artifacts. Omit `artifactIds` for all saved;
 *  the returned `skipped` count covers unsaved artifacts that have no R2 file. */
export const downloadNotebookArtifacts = (notebookId: string, artifactIds?: string[]) =>
  downloadZip(`/api/notebooks/${notebookId}/artifacts/download`, artifactIds);

// ---- Notebooks ----
/** "N corpora · M folios" for the masthead — two row-less counts on the backend. */
export const getArchiveCounts = () => request<{ corpora: number; folios: number }>("/api/counts");

export const getNotebooks = (opts?: { includeHidden?: boolean }) =>
  request<Notebook[]>(`/api/notebooks${opts?.includeHidden ? "?include_hidden=true" : ""}`);
export const syncNotebooks = () => request<Notebook[]>("/api/notebooks/sync", { method: "POST" });
export const createNotebook = (data: { title: string; cover_emoji?: string | null }) =>
  request<Notebook>("/api/notebooks", { method: "POST", body: JSON.stringify(data) });
export const deleteNotebook = (id: string) =>
  request<void>(`/api/notebooks/${id}`, { method: "DELETE" });
export const updateNotebook = (id: string, data: { title?: string; cover_emoji?: string | null }) =>
  request<Notebook>(`/api/notebooks/${id}`, {
    method: "PATCH", body: JSON.stringify(data),
  });
export const renameNotebook = (id: string, title: string) => updateNotebook(id, { title });
export const restoreNotebook = (id: string) =>
  request<Notebook>(`/api/notebooks/${id}/restore`, { method: "POST" });
export const removeNotebookFromRecent = (id: string) =>
  request<void>(`/api/notebooks/${id}/remove-from-recent`, { method: "POST" });

// ---- Sources ----
export const listSources = (notebookId: string) =>
  request<SourceRead[]>(`/api/notebooks/${notebookId}/sources`);
export const addSourceUrl = (notebookId: string, url: string) =>
  request<SourceRead>(`/api/notebooks/${notebookId}/sources/url`, {
    method: "POST", body: JSON.stringify({ url }),
  });
export const addSourceText = (notebookId: string, title: string, content: string) =>
  request<SourceRead>(`/api/notebooks/${notebookId}/sources/text`, {
    method: "POST", body: JSON.stringify({ title, content }),
  });
export async function addSourceFile(notebookId: string, file: File): Promise<SourceRead> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${BASE}/api/notebooks/${notebookId}/sources/file`, {
    method: "POST", body: form,
  });
  if (!res.ok) throw new Error(`API ${res.status}: ${await res.text()}`);
  return res.json();
}
export const getLiveArtifacts = (notebookId: string) =>
  request<LiveArtifactsResponse>(`/api/notebooks/${notebookId}/live-artifacts`);
export const getNotebookDescription = (notebookId: string) =>
  request<NotebookDescriptionResponse>(`/api/notebooks/${notebookId}/description`);

// ---- Research ("Discover sources") ----
export const startResearch = (
  notebookId: string,
  data: { query: string; source?: "web" | "drive"; mode?: "fast" | "deep" },
) =>
  request<{ task_id: string }>(`/api/notebooks/${notebookId}/research/start`, {
    method: "POST",
    body: JSON.stringify({ source: "web", mode: "fast", ...data }),
  });

export const getResearchStatus = (notebookId: string) =>
  request<ResearchStatusResponse>(`/api/notebooks/${notebookId}/research/status`);

export const importResearchSources = (
  notebookId: string,
  data: { task_id: string; sources: ResearchSource[] },
) =>
  request<void>(`/api/notebooks/${notebookId}/research/import`, {
    method: "POST",
    body: JSON.stringify(data),
  });
export const generateArtifact = (notebookId: string, data: GenerateRequest) =>
  request<LiveArtifact>(`/api/notebooks/${notebookId}/generate`, {
    method: "POST",
    body: JSON.stringify(data),
  });

// ---- Chat ----
export const askChat = (
  notebookId: string,
  question: string,
  opts?: { conversationId?: string; apiPrefix?: string; language?: string }
) => {
  const prefix = opts?.apiPrefix ?? "/api/notebooks";
  return request<ChatResponse>(`${prefix}/${notebookId}/chat`, {
    method: "POST",
    body: JSON.stringify({
      // `question` for /api/notebooks, `message` for /api/library-notebooks
      question,
      message: question,
      conversation_id: opts?.conversationId ?? null,
      language: opts?.language ?? null,
    }),
  });
};

// ---- Diagram studio ----
export interface DiagramAssistResponse {
  mermaid: string;
  explanation: string;
}
/** Ask the AI to create or edit a Mermaid diagram. Returns the full updated source.
 *  Pass a folio `notebookId` to ground edits in that folio's files. */
export const assistDiagram = (prompt: string, current: string, notebookId?: string | null) =>
  request<DiagramAssistResponse>("/api/diagrams/assist", {
    method: "POST",
    body: JSON.stringify({ prompt, current, notebook_id: notebookId ?? null }),
  });

export const getChatHistory = (notebookId: string, opts?: { conversationId?: string; apiPrefix?: string }) => {
  const prefix = opts?.apiPrefix ?? "/api/notebooks";
  const params = new URLSearchParams();
  if (opts?.conversationId) params.set("conversation_id", opts.conversationId);
  const qs = params.toString();
  return request<ChatHistoryResponse>(
    `${prefix}/${notebookId}/chat/history${qs ? `?${qs}` : ""}`
  );
};

export const saveArtifact = (data: {
  nlm_artifact_id: string;
  notebook_id: string;
  notebook_title?: string | null;
  artifact_type: string;
  file_format: string;
  title: string;
  nlm_created_at?: string | null;
}) => request<NLMArtifact>("/api/artifacts", { method: "POST", body: JSON.stringify(data) });

// ---- Artifacts ----
export const getArtifacts = (params: Record<string, string | number> = {}) => {
  const q = new URLSearchParams(params as Record<string, string>).toString();
  return request<ArtifactListResponse>(`/api/artifacts${q ? `?${q}` : ""}`);
};
export const updateArtifact = (id: string, data: Partial<NLMArtifact>) =>
  request<NLMArtifact>(`/api/artifacts/${id}`, { method: "PATCH", body: JSON.stringify(data) });
export const deleteArtifact = (id: string) =>
  request<void>(`/api/artifacts/${id}`, { method: "DELETE" });
export async function getArtifactContent(id: string): Promise<string> {
  const res = await fetch(`${BASE}/api/artifacts/${id}/content`);
  if (!res.ok) throw new Error(`API ${res.status}`);
  const buf = await res.arrayBuffer();
  return new TextDecoder("utf-8").decode(buf);
}

export const retryDownload = (id: string) =>
  request<NLMArtifact>(`/api/artifacts/${id}/retry-download`, { method: "POST" });
export const saveToLibrary = (id: string) =>
  request<{ library_item_id: string }>(`/api/artifacts/${id}/save-to-library`, { method: "POST" });

// ---- Library ----
export const getLibraryItems = (params: Record<string, string | number> = {}) => {
  const q = new URLSearchParams(params as Record<string, string>).toString();
  return request<LibraryListResponse>(`/api/library${q ? `?${q}` : ""}`);
};
export const getCollections = () => request<string[]>("/api/library/collections");
export const updateLibraryItem = (id: string, data: Partial<LibraryItem>) =>
  request<LibraryItem>(`/api/library/${id}`, { method: "PATCH", body: JSON.stringify(data) });
export const deleteLibraryItem = (id: string) =>
  request<void>(`/api/library/${id}`, { method: "DELETE" });
export const addLink = (data: Partial<LibraryItem>) =>
  request<LibraryItem>("/api/library/link", { method: "POST", body: JSON.stringify(data) });

// ---- Types ----

export interface LiveArtifact {
  nlm_id: string;
  title: string;
  artifact_type: string;
  file_format: string;
  created_at: string | null;
  is_completed: boolean;
  portal_id: string | null;
  download_status: "generating" | "pending" | "downloading" | "done" | "failed" | null;
  r2_url: string | null;
  download_error: string | null;
  /** True when the saved artifact is no longer present in NotebookLM
   *  (deleted in Google's UI), but we still have the file in R2. */
  only_in_portal?: boolean;
}

export interface GenerateRequest {
  artifact_type: string;
  description?: string;
  language?: string;
  // type-specific (each ignored if not relevant)
  audio_format?: string;
  audio_length?: string;
  video_format?: string;
  video_style?: string;
  report_format?: string;
  deck_format?: string;
  deck_length?: string;
  quiz_quantity?: string;
  quiz_difficulty?: string;
  info_orientation?: string;
  info_detail?: string;
  info_style?: string;
}

export interface LiveArtifactsResponse {
  notebook_id: string;
  notebook_title: string | null;
  artifacts: LiveArtifact[];
  /** True when NotebookLM couldn't be reached; artifacts are portal-saved copies only. */
  offline?: boolean;
  offline_reason?: string | null;
}

export interface Notebook {
  id: string;
  title: string;
  sources_count: number;
  is_owner: boolean;
  nlm_created_at: string | null;
  last_synced_at: string;
  hidden?: boolean;
  cover_emoji?: string | null;
}

export interface SourceRead {
  id: string;
  title: string | null;
  url: string | null;
  kind: string;       // "pdf", "youtube", "web_page", etc.
  status: number;     // 1=processing, 2=ready, 3=error
  is_ready: boolean;
  is_processing: boolean;
  is_error: boolean;
  created_at: string | null;
}

export interface NLMArtifact {
  id: string;
  nlm_artifact_id: string;
  notebook_id: string | null;
  notebook_title: string | null;
  artifact_type: string;
  file_format: string;
  title: string;
  summary: string;
  r2_url: string | null;
  file_size_bytes: number | null;
  download_status: "pending" | "downloading" | "done" | "failed";
  downloaded_at: string | null;
  download_error: string | null;
  nlm_created_at: string | null;
  portal_added_at: string;
  tags: string[];
  notes: string;
  library_item_id: string | null;
}

export interface ArtifactListResponse {
  items: NLMArtifact[];
  total: number;
}

export interface LibraryItem {
  id: string;
  title: string;
  description: string;
  source_type: "upload" | "drive" | "youtube_link" | "web_link";
  original_name: string;
  mime_type: string | null;
  file_ext: string | null;
  r2_url: string | null;
  file_size_bytes: number | null;
  is_link_only: boolean;
  external_url: string | null;
  drive_file_id: string | null;
  summary: string;
  tags: string[];
  collection: string | null;
  added_at: string;
  last_modified: string | null;
}

export interface LibraryListResponse {
  items: LibraryItem[];
  total: number;
}

export interface ChatReference {
  source_id: string;
  citation_number: number | null;
  cited_text: string | null;
}

export interface ChatResponse {
  answer: string;
  conversation_id: string;
  turn_number: number;
  is_follow_up: boolean;
  references: ChatReference[];
}

export interface ChatTurn {
  question: string;
  answer: string;
}

export interface ChatHistoryResponse {
  turns: ChatTurn[];
  conversation_id: string | null;
}

export interface SuggestedTopic {
  question: string;
  prompt: string;
}

export interface NotebookDescriptionResponse {
  summary: string;
  suggested_topics: SuggestedTopic[];
}

export interface ResearchSource {
  url: string;
  title: string;
  result_type: number | null;
  research_task_id: string | null;
}

export interface ResearchStatusResponse {
  status: "in_progress" | "completed" | "no_research";
  query: string;
  task_id: string | null;
  summary: string;
  sources: ResearchSource[];
}

// ---- Library Notebooks ----

export interface LibraryNotebook {
  id: string;
  title: string;
  description: string;
  cover_emoji: string | null;
  hidden: boolean;
  tags: string[];
  file_count: number;
  created_at: string;
  updated_at: string;
}

export interface LibraryFile {
  id: string;
  title: string;
  description: string;
  original_name: string;
  mime_type: string | null;
  file_ext: string | null;
  file_category: string;
  r2_url: string | null;
  file_size_bytes: number | null;
  notebook_id: string;
  added_at: string;
  last_modified: string | null;
}

export interface LibraryNotebookListResponse {
  items: LibraryNotebook[];
  total: number;
}

export const getLibraryNotebooks = (opts?: {
  includeHidden?: boolean;
  tags?: string[];
}) => {
  const params = new URLSearchParams();
  if (opts?.includeHidden) params.set("include_hidden", "true");
  for (const t of opts?.tags ?? []) params.append("tag", t);
  const qs = params.toString();
  return request<LibraryNotebookListResponse>(
    `/api/library-notebooks${qs ? `?${qs}` : ""}`
  );
};

export const createLibraryNotebook = (data: {
  title: string;
  cover_emoji?: string | null;
  tags?: string[];
}) =>
  request<LibraryNotebook>("/api/library-notebooks", {
    method: "POST",
    body: JSON.stringify(data),
  });

export const getLibraryNotebook = (id: string) =>
  request<LibraryNotebook>(`/api/library-notebooks/${id}`);

export const updateLibraryNotebook = (
  id: string,
  data: {
    title?: string;
    description?: string;
    cover_emoji?: string | null;
    tags?: string[];
  }
) =>
  request<LibraryNotebook>(`/api/library-notebooks/${id}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });

export const deleteLibraryNotebook = (id: string) =>
  request<void>(`/api/library-notebooks/${id}`, { method: "DELETE" });

export const hideLibraryNotebook = (id: string) =>
  request<LibraryNotebook>(`/api/library-notebooks/${id}/hide`, { method: "POST" });

export const restoreLibraryNotebook = (id: string) =>
  request<LibraryNotebook>(`/api/library-notebooks/${id}/restore`, { method: "POST" });

export const getLibraryNotebookFiles = (id: string, params?: { category?: string }) => {
  const q = params?.category ? `?category=${encodeURIComponent(params.category)}` : "";
  return request<LibraryFile[]>(`/api/library-notebooks/${id}/files${q}`);
};

export async function uploadLibraryNotebookFile(
  notebookId: string,
  file: File,
  category: string,
  title?: string
): Promise<LibraryFile> {
  const form = new FormData();
  form.append("file", file);
  form.append("category", category);
  if (title) form.append("title", title);
  const res = await fetch(`${BASE}/api/library-notebooks/${notebookId}/files/upload`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) throw new Error(`API ${res.status}: ${await res.text()}`);
  return res.json();
}

/** Ask the AI to generate a new artifact from the folio's existing files. */
export const generateLibraryArtifact = (
  notebookId: string,
  kind: "note" | "mindmap" | "quiz" | "flashcards" | "diagram",
  language?: string,
) =>
  request<LibraryFile>(`/api/library-notebooks/${notebookId}/generate`, {
    method: "POST",
    body: JSON.stringify({ kind, language: language ?? null }),
  });

export const deleteLibraryNotebookFile = (notebookId: string, fileId: string) =>
  request<void>(`/api/library-notebooks/${notebookId}/files/${fileId}`, { method: "DELETE" });

export const deleteLibraryNotebookFiles = (notebookId: string, fileIds: string[]) =>
  request<void>(`/api/library-notebooks/${notebookId}/files/bulk-delete`, {
    method: "POST",
    body: JSON.stringify({ file_ids: fileIds }),
  });

export const createLibraryNotebookFromFiles = (
  notebookId: string,
  data: {
    title: string;
    cover_emoji?: string | null;
    tags?: string[];
    file_ids: string[];
  },
) =>
  request<LibraryNotebook>(`/api/library-notebooks/${notebookId}/files/move-to-new-notebook`, {
    method: "POST",
    body: JSON.stringify(data),
  });

export interface PushFileResult {
  file_id: string;
  title: string;
  status: "pushed" | "skipped" | "error";
  reason: string;
  source_id: string | null;
}

export interface PushToCorpusResponse {
  notebook_id: string;
  notebook_title: string;
  results: PushFileResult[];
}

// Copy selected folio files into a NotebookLM notebook as sources. Pass
// target_notebook_id to push into an existing notebook, or new_title to create
// one. The folio is left untouched.
export const pushFolioToCorpus = (
  notebookId: string,
  data: {
    file_ids: string[];
    target_notebook_id?: string | null;
    new_title?: string | null;
    new_cover_emoji?: string | null;
  },
) =>
  request<PushToCorpusResponse>(`/api/library-notebooks/${notebookId}/push-to-corpus`, {
    method: "POST",
    body: JSON.stringify(data),
  });

export const updateLibraryNotebookFile = (
  notebookId: string,
  fileId: string,
  patch: { title?: string; description?: string; file_category?: string },
) =>
  request<LibraryFile>(`/api/library-notebooks/${notebookId}/files/${fileId}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });

/** Overwrite a stored text file's contents — used by the note editor. */
export const saveLibraryNoteContent = (
  notebookId: string,
  fileId: string,
  content: string,
) =>
  request<LibraryFile>(
    `/api/library-notebooks/${notebookId}/files/${fileId}/content`,
    { method: "PUT", body: JSON.stringify({ content }) },
  );

/** Content URL for a folio file, or a free-form file when notebookId is null. */
function fileContentPath(notebookId: string | null, fileId: string): string {
  return notebookId
    ? `/api/library-notebooks/${notebookId}/files/${fileId}/content`
    : `/api/free-forms/${fileId}/content`;
}

export async function getLibraryFileContent(
  notebookId: string | null,
  fileId: string,
  format?: "html"
): Promise<string> {
  const qs = format ? `?format=${format}` : "";
  const res = await fetch(`${BASE}${fileContentPath(notebookId, fileId)}${qs}`);
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.text();
}

/** Raw bytes — for client-side renderers (docx-preview, SheetJS, etc). */
export async function getLibraryFileBlob(
  notebookId: string | null,
  fileId: string
): Promise<ArrayBuffer> {
  const res = await fetch(`${BASE}${fileContentPath(notebookId, fileId)}`);
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.arrayBuffer();
}

/** Overwrite a stored file's bytes in place — used by the docx editor.
 *  Works for folio files and (with notebookId null) free-form files. */
export async function replaceLibraryFileBytes(
  notebookId: string | null,
  fileId: string,
  data: ArrayBuffer,
  filename: string,
  mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
): Promise<void> {
  const path = notebookId
    ? `/api/library-notebooks/${notebookId}/files/${fileId}/file`
    : `/api/free-forms/${fileId}/file`;
  const form = new FormData();
  form.append("file", new Blob([data], { type: mime }), filename);
  const res = await fetch(`${BASE}${path}`, { method: "PUT", body: form });
  if (!res.ok) throw new Error(`API ${res.status}: ${await res.text()}`);
}

// ---- Free Forms ----
// Standalone files that belong to no folio (library_items with notebook_id NULL).

export interface FreeFormFile {
  id: string;
  title: string;
  description: string;
  original_name: string;
  mime_type: string | null;
  file_ext: string | null;
  file_category: string;
  r2_url: string | null;
  file_size_bytes: number | null;
  tags: string[];
  added_at: string;
  last_modified: string | null;
}

export const getFreeFormFiles = () => request<FreeFormFile[]>("/api/free-forms");

export async function uploadFreeFormFile(
  file: File,
  category: string,
  title?: string,
  tags?: string[]
): Promise<FreeFormFile> {
  const form = new FormData();
  form.append("file", file);
  form.append("category", category);
  if (title) form.append("title", title);
  if (tags && tags.length > 0) form.append("tags", tags.join(","));
  const res = await fetch(`${BASE}/api/free-forms/upload`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) throw new Error(`API ${res.status}: ${await res.text()}`);
  return res.json();
}

export const updateFreeFormFile = (
  fileId: string,
  patch: { title?: string; description?: string; file_category?: string; tags?: string[] },
) =>
  request<FreeFormFile>(`/api/free-forms/${fileId}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });

export const deleteFreeFormFile = (fileId: string) =>
  request<void>(`/api/free-forms/${fileId}`, { method: "DELETE" });

/** Overwrite a stored text file's contents — used by the note editor. */
export const saveFreeFormNoteContent = (fileId: string, content: string) =>
  request<FreeFormFile>(`/api/free-forms/${fileId}/content`, {
    method: "PUT",
    body: JSON.stringify({ content }),
  });

/** Wipe persisted chat history for a library folio (used after saving as a note). */
export const clearLibraryChatHistory = (notebookId: string) =>
  request<void>(`/api/library-notebooks/${notebookId}/chat/history`, { method: "DELETE" });

/** Draft a description for the folio (does NOT persist — user reviews + Saves). */
export const generateLibraryNotebookDescription = (
  notebookId: string,
  language?: string,
) =>
  request<{ description: string }>(
    `/api/library-notebooks/${notebookId}/description/generate`,
    { method: "POST", body: JSON.stringify({ language: language ?? null }) },
  );
