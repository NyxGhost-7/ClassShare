
"use client";

import {
  Copy,
  Laptop,
  Send,
  CheckCircle2
} from "lucide-react";

import FileQueue from "./FileQueue";
import DeviceCard from "./DeviceCard";
import TransferProgress from "./TransferProgress";

export default function DropSender({
  deviceName,
  setDeviceName,
  files,
  onAddFiles,
  onRemoveFile,
  roomCode,
  receiverName,
  status,
  progress,
  busy,
  onCreate,
  onSend,
  onCopy
}) {
  const connected = Boolean(receiverName);

  return (
    <div className="space-y-5">

      <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">

        <div className="flex items-center gap-3">
          <Laptop size={28}/>

          <div>
            <h2 className="font-bold">Send to another device</h2>
            <p className="text-xs text-slate-400">
              Create a temporary secure session
            </p>
          </div>
        </div>

        <label className="mb-2 mt-5 block text-sm">
          Your device name
        </label>

        <input
          value={deviceName}
          onChange={(event) =>
            setDeviceName(event.target.value)
          }
          maxLength={40}
          placeholder="Ayush's MacBook"
          disabled={busy || Boolean(roomCode)}
          className="w-full rounded-xl border border-white/10 bg-black px-4 py-3 outline-none focus:border-white/40 disabled:opacity-50"
        />

      </div>

      <FileQueue
        files={files}
        onAdd={onAddFiles}
        onRemove={onRemoveFile}
        disabled={busy || Boolean(roomCode)}
      />

      {!roomCode ? (
        <button
          disabled={busy || !files.length || !deviceName.trim()}
          onClick={onCreate}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-white py-4 font-bold text-black disabled:opacity-40"
        >
          Create Drop session
        </button>
      ) : (
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">

          <p className="text-xs text-slate-400">
            SHARE THIS CODE
          </p>

          <h2 className="my-5 text-center text-4xl font-black tracking-[0.2em]">
            {roomCode}
          </h2>

          <button
            onClick={onCopy}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 py-3 text-sm"
          >
            <Copy size={16}/> Copy invitation link
          </button>

          <div className="mt-5">
            <DeviceCard
              name={receiverName || "Waiting for receiver"}
              role="receiver"
              status={connected ? "connected" : "waiting"}
            />
          </div>

          {connected && (
            <button
              onClick={onSend}
              disabled={busy || status === "approval" || status === "connecting" || status === "transferring"}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-white py-3 font-bold text-black disabled:opacity-40"
            >
              <Send size={17}/>
              Send {files.length} files
            </button>
          )}

          {status === "approval" && (
            <p className="mt-3 text-center text-xs text-yellow-400">
              Waiting for receiver approval
            </p>
          )}

          {status === "completed" && (
            <p className="mt-3 flex items-center justify-center gap-2 text-sm text-green-400">
              <CheckCircle2 size={16}/>
              Transfer completed
            </p>
          )}

          <div className="mt-5">
            <TransferProgress
              status={status}
              progress={progress}
            />
          </div>

        </div>
      )}

    </div>
  );
}
