import { useEffect, useRef, useState } from "react";
import { FileVideo, Link2, Loader2, Sparkles, Upload, X } from "lucide-react";
import { api, type Account, type Video } from "../api";
import { useApi } from "../hooks";
import { Platform, Toggle, useToast } from "./ui";

const RIGHTS = [
  { id: "own", label: "My own content" },
  { id: "licensed", label: "Licensed / Creative Commons" },
  { id: "creator_permission", label: "Creator gave permission" },
  { id: "clipping_campaign", label: "Clipping campaign" },
];
const VIDEO_EXTENSIONS = new Set(["mp4", "mov", "mkv", "webm"]);
const DEFAULT_MAX_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024;
type InputSource = "url" | "upload";
type UploadStatus = "idle" | "ready" | "uploading" | "validating" | "queued" | "failed";

/** The main entry point: paste a video link or upload a video, confirm rights, get clips. */
export function PasteLink({ onQueued }: { onQueued?: () => void }) {
  const toast = useToast();
  const { data: accounts } = useApi<Account[]>("/accounts");
  const inputRef = useRef<HTMLInputElement>(null);
  const [source, setSource] = useState<InputSource>("url");
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [maxUploadBytes, setMaxUploadBytes] = useState(DEFAULT_MAX_UPLOAD_BYTES);
  const [uploadError, setUploadError] = useState("");
  const [uploadStatus, setUploadStatus] = useState<UploadStatus>("idle");
  const [uploadProgress, setUploadProgress] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [rights, setRights] = useState("own");
  const [attest, setAttest] = useState(false);
  const [proof, setProof] = useState("");
  const [credit, setCredit] = useState("");
  const [niche, setNiche] = useState("");
  const [hinglish, setHinglish] = useState(false);
  const [auto, setAuto] = useState(false);
  const [top, setTop] = useState(3);
  const [pages, setPages] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);
  const [nudge, setNudge] = useState(false);

  useEffect(() => {
    api.get<{ max_size_bytes: number }>("/upload-config")
      .then((config) => setMaxUploadBytes(config.max_size_bytes))
      .catch(() => setUploadError("Could not load the upload limit. The server will still validate the file."));
  }, []);

  function chooseFile(selected: File | undefined) {
    if (!selected) return;
    const extension = selected.name.split(".").pop()?.toLowerCase() || "";
    if (!VIDEO_EXTENSIONS.has(extension)) {
      setFile(null);
      setUploadStatus("failed");
      setUploadError("Unsupported video format. Choose an MP4, MOV, MKV, or WEBM file.");
      return;
    }
    if (selected.size > maxUploadBytes) {
      setFile(null);
      setUploadStatus("failed");
      setUploadError(`This file is too large. Maximum upload size is ${formatBytes(maxUploadBytes)}.`);
      return;
    }
    setFile(selected);
    setUploadError("");
    setUploadProgress(0);
    setUploadStatus("ready");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (source === "url" && !url.trim()) return;
    if (source === "upload" && !file) return;
    if (!attest) { setNudge(true); return; }
    setBusy(true);
    try {
      const options = {
        url, rights_type: rights, attest, proof_url: proof, credit_text: credit, niche,
        caption_script: hinglish ? "latin" : "native", accounts: pages, auto_publish: auto, auto_publish_top: top,
      };
      if (source === "upload" && file) {
        setUploadError("");
        setUploadStatus("uploading");
        setUploadProgress(0);
        await api.uploadWithProgress<{ video: Video }>("/quick/upload", file, { options: JSON.stringify(options) }, (progress) => {
          setUploadProgress(progress);
          if (progress === 100) setUploadStatus("validating");
        });
        setUploadStatus("queued");
        setUploadProgress(100);
        toast("ok", "Upload complete. Your video is queued for clipping.");
      } else {
        await api.post("/quick", options);
        toast("ok", "Queued. Clips will appear in Review as they're ready.");
        setUrl("");
        setAttest(false);
      }
      onQueued?.();
    } catch (err) {
      if (source === "upload") {
        const message = (err as Error).message;
        setUploadStatus("failed");
        setUploadError(message);
      }
      toast("err", (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const needsProof = rights !== "own";
  const canSubmit = source === "url" ? !!url.trim() : !!file;
  return (
    <form onSubmit={submit} className="card overflow-hidden">
      <div className="border-b border-line p-5">
        <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Video input source">
          <button type="button" aria-pressed={source === "url"} onClick={() => setSource("url")}
            className={source === "url" ? "btn-primary" : "btn-outline"}>
            <Link2 size={16} /> YouTube Video URL
          </button>
          <button type="button" aria-pressed={source === "upload"} onClick={() => setSource("upload")}
            className={source === "upload" ? "btn-primary" : "btn-outline"}>
            <Upload size={16} /> Upload Video From Computer
          </button>
        </div>
        {source === "url" ? (
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="relative flex-1">
              <Link2 size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-mute" />
              <input className="input !rounded-2xl !py-3.5 !pl-11 text-base"
                placeholder="Paste a YouTube (or any) video link, or a file path…"
                value={url} onChange={(e) => setUrl(e.target.value)} autoFocus />
            </div>
            <button className="btn-primary !rounded-2xl !px-6 !py-3.5 text-base" disabled={busy || !canSubmit}>
              {busy ? <Loader2 size={18} className="animate-spin" /> : <Sparkles size={18} />} Make clips
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <input ref={inputRef} type="file" className="sr-only" accept=".mp4,.mov,.mkv,.webm,video/mp4,video/quicktime,video/x-matroska,video/webm"
              onChange={(e) => chooseFile(e.target.files?.[0])} />
            <button type="button" disabled={busy}
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => { e.preventDefault(); setDragging(false); chooseFile(e.dataTransfer.files[0]); }}
              className={`flex min-h-32 w-full flex-col items-center justify-center rounded-2xl border border-dashed px-4 py-6 text-center transition-colors disabled:opacity-50 ${
                dragging ? "border-brand bg-brand/10" : "border-line bg-raised/50 hover:border-brand/60 hover:bg-hover"}`}>
              <Upload size={22} className="mb-2 text-brand" />
              <span className="text-sm font-medium">{dragging ? "Drop your video here" : "Drag and drop a video, or browse"}</span>
              <span className="mt-1 text-xs text-mute">MP4, MOV, MKV, or WEBM · up to {formatBytes(maxUploadBytes)}</span>
            </button>
            {file && (
              <div className="rounded-xl border border-line bg-raised/50 px-4 py-3">
                <div className="flex flex-wrap items-center gap-3">
                  <FileVideo size={18} className="shrink-0 text-brand" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium" title={file.name}>{file.name}</div>
                    <div className="text-xs text-mute">{formatBytes(file.size)} · {uploadStatusText(uploadStatus)}</div>
                  </div>
                  {!busy && <button type="button" className="btn-ghost !p-1.5" aria-label="Remove selected video"
                    onClick={() => { setFile(null); setUploadStatus("idle"); setUploadProgress(0); setUploadError(""); }}>
                    <X size={15} />
                  </button>}
                </div>
                {(uploadStatus === "uploading" || uploadStatus === "validating" || uploadStatus === "queued") && (
                  <div className="mt-3">
                    <div className="mb-1 flex justify-between text-xs text-dim">
                      <span>{uploadStatus === "validating" ? "Validating and queueing…" : uploadStatus === "queued" ? "Upload complete" : "Uploading…"}</span>
                      <span>{uploadProgress}%</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-hover">
                      <div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${uploadProgress}%` }} />
                    </div>
                  </div>
                )}
              </div>
            )}
            {uploadError && <p role="alert" className="text-sm text-bad">{uploadError}</p>}
            <div className="flex justify-end">
              <button className="btn-primary !rounded-2xl !px-6 !py-3.5 text-base" disabled={busy || !canSubmit}>
                {busy ? <Loader2 size={18} className="animate-spin" /> : <Sparkles size={18} />} Make clips
              </button>
            </div>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-line bg-raised/50 px-5 py-3 text-sm">
        <select className="input !w-auto !py-1.5" value={rights} onChange={(e) => setRights(e.target.value)} aria-label="Rights">
          {RIGHTS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
        </select>
        <label className="flex cursor-pointer items-center gap-2">
          <input type="checkbox" checked={attest} onChange={(e) => { setAttest(e.target.checked); setNudge(false); }} className="h-4 w-4 accent-[var(--brand)]" />
          <span className={nudge ? "font-medium text-brand" : ""}>I own this video or have permission to clip it</span>
        </label>
        {nudge && <span className="text-xs text-brand">Confirm this to start.</span>}
        <button type="button" className="btn-ghost ml-auto !px-2 !py-1 text-xs" onClick={() => setMore(!more)}>{more ? "Fewer options" : "More options"}</button>
      </div>
      {(more || needsProof) && (
        <div className="grid gap-3 border-t border-line px-5 py-4 md:grid-cols-4">
          {needsProof && (
            <label className="md:col-span-2"><span className="label">Proof link (licence, permission email, campaign)</span>
              <input className="input" value={proof} onChange={(e) => setProof(e.target.value)} placeholder="https://…" /></label>
          )}
          <label><span className="label">Credit shown on clips</span>
            <input className="input" value={credit} onChange={(e) => setCredit(e.target.value)} placeholder="e.g. The Diary Of A CEO" /></label>
          <label><span className="label">Niche</span>
            <input className="input" value={niche} onChange={(e) => setNiche(e.target.value)} placeholder="business, fitness…" /></label>
          {more && (
            <>
              <div className="flex items-end md:col-span-2"><Toggle checked={auto} onChange={setAuto} label={<span>Hands-off: post the best {top} clips automatically</span>} /></div>
              <label><span className="label">Clips to auto-post</span>
                <input type="number" min={1} max={10} className="input" value={top} onChange={(e) => setTop(Number(e.target.value))} /></label>
              <div className="md:col-span-2">
                <span className="label">Post to pages (default: all matching)</span>
                <div className="flex flex-wrap gap-2">
                  {(accounts || []).filter((a) => a.active).map((a) => (
                    <button type="button" key={a.id} onClick={() => setPages((p) => p.includes(a.id) ? p.filter((x) => x !== a.id) : [...p, a.id])}
                      className={`chip !py-1 ${pages.includes(a.id) ? "!border-brand text-ink" : ""}`}><Platform p={a.platform} size={12} />{a.name}</button>
                  ))}
                  {!accounts?.length && <span className="text-xs text-mute">Connect pages under Pages first.</span>}
                </div>
              </div>
              <div className="flex items-end"><Toggle checked={hinglish} onChange={setHinglish} label="Hindi → Hinglish captions" /></div>
            </>
          )}
        </div>
      )}
    </form>
  );
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  if (bytes >= 1024 * 1024) return `${Math.ceil(bytes / (1024 * 1024))} MB`;
  return `${Math.ceil(bytes / 1024)} KB`;
}

function uploadStatusText(status: UploadStatus): string {
  switch (status) {
    case "ready": return "Ready to upload";
    case "uploading": return "Uploading";
    case "validating": return "Validating";
    case "queued": return "Queued for clipping";
    case "failed": return "Upload failed";
    default: return "Selected";
  }
}
