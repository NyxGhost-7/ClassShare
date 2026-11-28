
"use client";

import { useRef, useState } from "react";
import { File, FilePlus, X } from "lucide-react";

import {
  MAX_DROP_FILES,
  MAX_DROP_BYTES
} from "../../lib/drop/fileTransfer";

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;

  return `${(bytes / 1048576).toFixed(2)} MB`;
}

export default function FileQueue({
  files,
  onAdd,
  onRemove,
  disabled = false
}) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");

  function addFiles(incoming) {
    const selected = Array.from(incoming || []);

    if (!selected.length) return;

    const combined = [...files, ...selected.map((file) => ({
      id: crypto.randomUUID(),
      file
    }))];

    if (combined.length > MAX_DROP_FILES) {
      setError(`Maximum ${MAX_DROP_FILES} files allowed`);
      return;
    }

    const total = combined.reduce(
      (sum, item) => sum + item.file.size,
      0
    );

    if (total > MAX_DROP_BYTES) {
      setError("Maximum total transfer size is 512MB");
      return;
    }

    if (combined.some((item) => item.file.size === 0)) {
      setError("Empty files cannot be shared");
      return;
    }

    setError("");
    onAdd(selected);
  }

  const totalBytes = files.reduce(
    (sum, item) => sum + item.file.size,
    0
  );

  return (
    <div className="space-y-4">

      <div
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);

          if (!disabled) {
            addFiles(event.dataTransfer.files);
          }
        }}
        onClick={() => !disabled && inputRef.current?.click()}
        className={`cursor-pointer rounded-2xl border border-dashed p-8 text-center transition ${
          dragging
            ? "border-green-400 bg-green-400/10"
            : "border-white/20 bg-white/[0.03] hover:bg-white/[0.06]"
        } ${disabled ? "pointer-events-none opacity-50" : ""}`}
      >

        <FilePlus size={32} className="mx-auto text-slate-300"/>

        <p className="mt-4 font-semibold">
          Drop files here or browse
        </p>

        <p className="mt-1 text-xs text-slate-500">
          Up to 20 files · 512MB total
        </p>

        <input
          ref={inputRef}
          type="file"
          multiple
          hidden
          onChange={(event) => {
            addFiles(event.target.files);
            event.target.value = "";
          }}
        />

      </div>

      {error && (
        <p className="text-sm text-red-400">{error}</p>
      )}

      {files.length > 0 && (
        <div className="space-y-3">

          <div className="flex items-center justify-between text-sm">
            **Files to send**
            <span className="text-xs text-slate-400">
              {files.length} files · {formatBytes(totalBytes)}
            </span>
          </div>

          {files.map((item) => (
            <div
              key={item.id}
              className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-3"
            >

              <File size={20} className="shrink-0 text-slate-400"/>

              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {item.file.name}
                </p>

                <p className="text-xs text-slate-500">
                  {formatBytes(item.file.size)}
                </p>
              </div>

              <button
                type="button"
                disabled={disabled}
                onClick={() => onRemove(item.id)}
                className="text-slate-400 hover:text-red-400 disabled:opacity-30"
              >
                <X size={17}/>
              </button>

            </div>
          ))}

        </div>
      )}

    </div>
  );
}
