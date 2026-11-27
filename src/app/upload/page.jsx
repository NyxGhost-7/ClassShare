"use client";

import { Suspense, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";

import {
  ArrowLeft,
  Upload,
  Link as LinkIcon,
  FileUp,
  Loader2,
  FileText,
  CheckCircle2,
  AlertCircle,
  X,
  Clock3,
} from "lucide-react";

import Navbar from "../../components/Navbar";

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_QUEUE_SIZE = 20;

function getFilenameTitle(fileName = "") {
  return fileName
    .replace(/\.[^/.]+$/, "")
    .replace(/[_-]+/g, " ")
    .trim();
}

function UploadContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const classroomId = searchParams.get("classroomId");

  const [mode, setMode] = useState("file");
  const [files, setFiles] = useState([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [url, setUrl] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const completedCount = files.filter(
    (item) => item.status === "success"
  ).length;

  const pendingCount = files.length - completedCount;

  const handleFilesSelected = async (event) => {
    const selectedFiles = Array.from(event.target.files || []);

    // Reset input so the same file can be selected again.
    event.target.value = "";

    if (!selectedFiles.length) return;

    const validFiles = selectedFiles.filter((file) => {
      if (file.size === 0) {
        setError(`${file.name} is empty and cannot be queued.`);
        return false;
      }

      if (file.size > MAX_FILE_SIZE) {
        setError(`${file.name} exceeds the 10MB file limit.`);
        return false;
      }

      return true;
    });

    if (!validFiles.length) return;

    if (files.length + validFiles.length > MAX_QUEUE_SIZE) {
      setError(`Maximum ${MAX_QUEUE_SIZE} files are allowed in the queue.`);
      return;
    }

    setError("");

    const newItems = validFiles.map((file) => ({
      id: crypto.randomUUID(),
      file,
      title: getFilenameTitle(file.name),
      source: "filename",
      status: "detecting",
      message: "",
    }));

    setFiles((previous) => [...previous, ...newItems]);

    // Detect metadata titles independently for every selected file.
    await Promise.all(
      newItems.map(async (item) => {
        let detectedTitle = item.title;
        let source = "filename";

        try {
          const body = new FormData();
          body.append("file", item.file);

          const response = await fetch("/api/resource/metadata", {
            method: "POST",
            body,
          });

          if (response.ok) {
            const data = await response.json();

            if (typeof data.title === "string" && data.title.trim()) {
              detectedTitle = data.title.trim();
              source = data.source || "document";
            }
          }
        } catch (metadataError) {
          console.error(
            `TITLE DETECTION FAILED: ${item.file.name}`,
            metadataError
          );
        }

        setFiles((previous) =>
          previous.map((current) =>
            current.id === item.id
              ? {
                  ...current,
                  title: detectedTitle,
                  source,
                  status: "queued",
                }
              : current
          )
        );
      })
    );
  };

  // --------------------------------------
  // REMOVE FILE FROM QUEUE
  // --------------------------------------

  const removeFromQueue = (fileId) => {
    setFiles((previous) =>
      previous.filter(
        (item) =>
          item.id !== fileId ||
          item.status === "success" ||
          item.status === "uploading"
      )
    );
  };

  // --------------------------------------
  // READ API RESPONSE SAFELY
  // --------------------------------------

  const readApiResponse = async (response) => {
    const contentType = response.headers.get("content-type") || "";

    if (contentType.includes("application/json")) {
      return response.json();
    }

    const responseText = await response.text();
    throw new Error(
      responseText || `Server error: ${response.status}`
    );
  };

  // --------------------------------------
  // UPLOAD QUEUE ONE FILE AT A TIME
  // --------------------------------------

  const uploadQueue = async () => {
    if (!files.length) {
      setError("Please add files to the upload queue.");
      return;
    }

    if (files.some((item) => item.status === "detecting")) {
      setError("Please wait until title detection is complete.");
      return;
    }

    const pendingFiles = files.filter(
      (item) => item.status !== "success"
    );

    if (!pendingFiles.length) {
      router.push(`/classroom/${classroomId}`);
      return;
    }

    if (pendingFiles.some((item) => !item.title.trim())) {
      setError("Every queued file must have a title.");
      return;
    }

    setError("");
    setLoading(true);

    let failedCount = 0;

    try {
      // IMPORTANT: await inside this loop makes uploads sequential.
      for (const item of files) {
        // Never upload files that already completed successfully.
        if (item.status === "success") continue;

        setFiles((previous) =>
          previous.map((current) =>
            current.id === item.id
              ? { ...current, status: "uploading", message: "" }
              : current
          )
        );

        try {
          const formData = new FormData();

          // Send exactly ONE file in each request.
          formData.append("file", item.file);
          formData.append("title", item.title.trim());
          formData.append("description", description.trim());
          formData.append("classroomId", classroomId);

          const response = await fetch("/api/resource/upload", {
            method: "POST",
            body: formData,
          });

          const data = await readApiResponse(response);

          if (!response.ok) {
            throw new Error(data.message || "File upload failed.");
          }

          const resource = data.resource || data.resources?.[0];

          if (!resource) {
            throw new Error("Upload response did not contain a resource.");
          }

          window.dispatchEvent(
            new CustomEvent("resource-uploaded", {
              detail: resource,
            })
          );

          setFiles((previous) =>
            previous.map((current) =>
              current.id === item.id
                ? { ...current, status: "success", message: "" }
                : current
            )
          );
        } catch (uploadError) {
          console.error(`UPLOAD FAILED: ${item.file.name}`, uploadError);
          failedCount += 1;

          setFiles((previous) =>
            previous.map((current) =>
              current.id === item.id
                ? {
                    ...current,
                    status: "failed",
                    message: uploadError.message || "Upload failed.",
                  }
                : current
            )
          );
        }
      }

      if (failedCount > 0) {
        setError(
          `${failedCount} file(s) failed. Successful files are saved. Click the upload button again to retry failed files.`
        );
        return;
      }

      router.push(`/classroom/${classroomId}`);
    } finally {
      setLoading(false);
    }
  };

  // --------------------------------------
  // FORM SUBMIT: FILE QUEUE OR LINK
  // --------------------------------------

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");

    if (!classroomId) {
      setError("Invalid classroom ID. Make sure ?classroomId= is in the URL.");
      return;
    }

    if (mode === "file") {
      await uploadQueue();
      return;
    }

    if (!title.trim()) {
      setError("Please enter a title.");
      return;
    }

    if (!url.trim()) {
      setError("Please enter a URL.");
      return;
    }

    try {
      setLoading(true);

      const response = await fetch("/api/resource", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          url: url.trim(),
          classroomId,
        }),
      });

      const data = await readApiResponse(response);

      if (!response.ok) {
        throw new Error(data.message || "Failed to add link.");
      }

      if (data.resource) {
        window.dispatchEvent(
          new CustomEvent("resource-uploaded", {
            detail: data.resource,
          })
        );
      }

      router.push(`/classroom/${classroomId}`);
    } catch (submitError) {
      console.error("LINK UPLOAD ERROR:", submitError);
      setError(submitError.message || "Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  // --------------------------------------
  // QUEUE STATUS UI
  // --------------------------------------

  const getStatus = (status) => {
    switch (status) {
      case "detecting":
        return {
          label: "Detecting title",
          className: "bg-yellow-500/10 text-yellow-400",
          icon: <Loader2 size={13} className="animate-spin" />,
        };
      case "uploading":
        return {
          label: "Uploading",
          className: "bg-blue-500/10 text-blue-400",
          icon: <Loader2 size={13} className="animate-spin" />,
        };
      case "success":
        return {
          label: "Completed",
          className: "bg-green-500/10 text-green-400",
          icon: <CheckCircle2 size={13} />,
        };
      case "failed":
        return {
          label: "Failed",
          className: "bg-red-500/10 text-red-400",
          icon: <AlertCircle size={13} />,
        };
      default:
        return {
          label: "Queued",
          className: "bg-white/10 text-slate-400",
          icon: <Clock3 size={13} />,
        };
    }
  };

  return (
    <div className="min-h-screen bg-black text-white">
      <Navbar />

      <main className="mx-auto max-w-2xl px-6 py-10">
        <button
          type="button"
          onClick={() => router.back()}
          className="mb-8 flex items-center gap-2 text-sm text-slate-400 transition hover:text-white"
        >
          <ArrowLeft size={17} />
          Back to Classroom
        </button>

        <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-6 sm:p-8">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/5 text-white">
            <Upload size={24} />
          </div>

          <h1 className="mt-6 text-3xl font-black">Add Resource</h1>

          <p className="mt-2 text-slate-400">
            Add multiple study files to a queue or share a useful link.
          </p>

          {/* Upload mode */}
          <div className="mt-8 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                setMode("file");
                setError("");
              }}
              disabled={loading}
              className={`flex items-center justify-center gap-2 rounded-xl border py-3 text-sm font-semibold transition ${
                mode === "file"
                  ? "border-white bg-white text-black"
                  : "border-white/10 bg-white/5 text-slate-400 hover:bg-white/10"
              }`}
            >
              <FileUp size={17} />
              Upload Files
            </button>

          
          </div>

          <form onSubmit={handleSubmit} className="mt-8 space-y-5">
            {/* FILE QUEUE */}
            {mode === "file" && (
              <div className="space-y-5">
                <label
                  className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-white/20 bg-white/[0.03] px-6 py-10 text-center transition hover:bg-white/[0.06] ${
                    loading ? "pointer-events-none opacity-50" : ""
                  }`}
                >
                  <FileUp size={32} className="text-slate-300" />

                  <span className="mt-3 text-sm font-semibold">
                    Add files to upload queue
                  </span>

                  <span className="mt-1 text-xs text-slate-500">
                    PDF, DOC, DOCX, PPT, PPTX, images and videos
                  </span>

                  <span className="mt-1 text-xs text-slate-500">
                    Maximum 10MB per file · Up to 20 files
                  </span>

                  <input
                    type="file"
                    multiple
                    className="hidden"
                    disabled={loading}
                    accept=".pdf,.doc,.docx,.ppt,.pptx,.jpg,.jpeg,.png,.webp,.gif,.mp4,.webm,.mov,.mkv"
                    onChange={handleFilesSelected}
                  />
                </label>

                {files.length > 0 && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="font-semibold">Upload Queue</h2>
                        <p className="mt-1 text-xs text-slate-500">
                          Files upload one by one in the order shown.
                        </p>
                      </div>

                      <span className="rounded-full bg-white/10 px-3 py-1 text-xs text-slate-300">
                        {completedCount}/{files.length} completed
                      </span>
                    </div>

                    {/* Queue summary */}
                    <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-green-400 transition-all"
                        style={{
                          width: `${files.length ? (completedCount / files.length) * 100 : 0}%`,
                        }}
                      />
                    </div>

                    {files.map((item, index) => {
                      const status = getStatus(item.status);

                      return (
                        <div
                          key={item.id}
                          className="space-y-3 rounded-xl border border-white/10 bg-white/[0.04] p-4"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex min-w-0 items-start gap-3">
                              <div className="mt-0.5 rounded-lg bg-white/5 p-2">
                                <FileText size={19} className="text-slate-300" />
                              </div>

                              <div className="min-w-0">
                                <p className="break-all text-sm font-semibold">
                                  {index + 1}. {item.file.name}
                                </p>
                                <p className="mt-1 text-xs text-slate-500">
                                  {(item.file.size / (1024 * 1024)).toFixed(2)} MB
                                </p>
                              </div>
                            </div>

                            <span
                              className={`flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs ${status.className}`}
                            >
                              {status.icon}
                              {status.label}
                            </span>
                          </div>

                          <div>
                            <label className="mb-2 block text-xs font-medium text-slate-400">
                              Resource Title
                            </label>

                            <input
                              value={item.title}
                              disabled={
                                loading || item.status === "success"
                              }
                              onChange={(event) =>
                                setFiles((previous) =>
                                  previous.map((current) =>
                                    current.id === item.id
                                      ? {
                                          ...current,
                                          title: event.target.value,
                                        }
                                      : current
                                  )
                                )
                              }
                              placeholder="Enter resource title"
                              className="w-full rounded-xl border border-white/10 bg-black px-4 py-3 text-sm outline-none transition placeholder:text-slate-600 focus:border-white/30 disabled:cursor-not-allowed disabled:opacity-50"
                            />

                            <p className="mt-1 text-xs text-slate-500">
                              {item.status === "detecting"
                                ? "Checking document metadata..."
                                : item.source === "document"
                                  ? "Title suggested from document metadata · You can edit it"
                                  : "Title suggested from filename · You can edit it"}
                            </p>
                          </div>

                          {item.message && (
                            <p className="text-xs text-red-400">
                              {item.message}
                            </p>
                          )}

                          <div className="flex justify-end">
                            <button
                              type="button"
                              disabled={
                                loading ||
                                item.status === "success" ||
                                item.status === "uploading"
                              }
                              onClick={() => removeFromQueue(item.id)}
                              className="flex items-center gap-1 text-xs text-red-400 transition hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-30"
                            >
                              <X size={14} />
                              Remove
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* LINK FORM */}
         

            {/* SHARED DESCRIPTION */}
            <div>
              <label className="mb-2 block text-sm font-medium">
                Description
              </label>
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Add a short description..."
                rows={4}
                disabled={loading}
                className="w-full resize-none rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none transition placeholder:text-slate-600 focus:border-white/30 disabled:cursor-not-allowed disabled:opacity-50"
              />
            </div>

            {/* ERROR */}
            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-300">
                <AlertCircle size={17} className="mt-0.5 shrink-0" />
                <p>{error}</p>
              </div>
            )}

            {/* SUBMIT */}
            <button
              type="submit"
              disabled={
                loading ||
                (mode === "file" &&
                  (files.length === 0 ||
                    files.some((item) => item.status === "detecting")))
              }
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-white py-3.5 font-bold text-black transition hover:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  Uploading one by one...
                </>
              ) : (
                <>
                  <Upload size={18} />
                  {mode === "file"
                    ? pendingCount > 0
                      ? `Upload ${pendingCount} File${pendingCount === 1 ? "" : "s"}`
                      : "Upload Files"
                    : "Add Link"}
                </>
              )}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}

export default function UploadPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-black text-white">
          <div className="flex items-center gap-3 text-slate-400">
            <Loader2 size={22} className="animate-spin" />
            Loading upload page...
          </div>
        </div>
      }
    >
      <UploadContent />
    </Suspense>
  );
}
