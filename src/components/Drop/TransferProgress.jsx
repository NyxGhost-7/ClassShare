
import {
  CheckCircle2,
  Loader2,
  AlertCircle
} from "lucide-react";

export default function TransferProgress({
  status,
  progress = 0,
  title = "File transfer",
  detail = ""
}) {
  if (!status || status === "idle") return null;

  const completed = status === "completed";
  const failed = status === "failed";

  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">

      <div className="flex items-center justify-between">

        <div>
          <h3 className="font-bold">{title}</h3>

          <p className="mt-1 text-xs text-slate-400">
            {detail || status}
          </p>
        </div>

        {completed ? (
          <CheckCircle2 className="text-green-400"/>
        ) : failed ? (
          <AlertCircle className="text-red-400"/>
        ) : (
          <Loader2 className="animate-spin text-slate-300"/>
        )}

      </div>

      <div className="mt-5 h-2 overflow-hidden rounded-full bg-white/10">

        <div
          className="h-full rounded-full bg-green-400 transition-all duration-300"
          style={{ width: `${Math.min(100, progress)}%` }}
        />

      </div>

      <div className="mt-2 flex justify-between text-xs text-slate-400">
        <span>{Math.round(progress)}%</span>

        <span>
          {completed ? "Completed" : failed ? "Failed" : "Transferring"}
        </span>
      </div>

    </div>
  );
}
