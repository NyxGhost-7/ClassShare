
import { Check, File, X } from "lucide-react";

function formatBytes(bytes) {
  return bytes < 1048576
    ? `${(bytes / 1024).toFixed(1)} KB`
    : `${(bytes / 1048576).toFixed(2)} MB`;
}

export default function IncomingRequest({
  request,
  onAccept,
  onDecline,
  busy = false
}) {
  if (!request) return null;

  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">

      <p className="text-xs uppercase tracking-wider text-slate-500">
        Incoming Drop request
      </p>

      <h3 className="mt-2 text-xl font-bold">
        {request.senderName}
      </h3>

      <p className="mt-1 text-sm text-slate-400">
        Wants to send you these files.
      </p>

      <div className="mt-5 space-y-2">
        {request.files.map((file) => (
          <div
            key={file.id}
            className="flex items-center gap-3 rounded-xl bg-black/30 p-3"
          >
            <File size={18}/>

            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">
                {file.name}
              </p>

              <p className="text-xs text-slate-500">
                {formatBytes(file.size)}
              </p>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-4 flex justify-between text-sm text-slate-400">
        <span>{request.files.length} files</span>
        <span>{formatBytes(request.totalBytes)}</span>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3">

        <button
          disabled={busy}
          onClick={onDecline}
          className="flex items-center justify-center gap-2 rounded-xl border border-white/10 py-3 text-sm font-semibold"
        >
          <X size={16}/> Decline
        </button>

        <button
          disabled={busy}
          onClick={onAccept}
          className="flex items-center justify-center gap-2 rounded-xl bg-white py-3 text-sm font-bold text-black disabled:opacity-50"
        >
          <Check size={16}/> Accept
        </button>

      </div>

    </div>
  );
}
