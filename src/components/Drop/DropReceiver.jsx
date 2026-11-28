
"use client";

import {
  Download,
  Smartphone
} from "lucide-react";

import DeviceCard from "./DeviceCard";
import IncomingRequest from "./IncomingRequest";
import TransferProgress from "./TransferProgress";

function formatBytes(bytes) {
  return bytes < 1048576
    ? `${(bytes / 1024).toFixed(1)} KB`
    : `${(bytes / 1048576).toFixed(2)} MB`;
}

export default function DropReceiver({
  deviceName,
  setDeviceName,
  code,
  setCode,
  senderName,
  connected,
  incomingRequest,
  receivedFiles,
  status,
  progress,
  busy,
  onJoin,
  onAccept,
  onDecline
}) {
  return (
    <div className="space-y-5">

      <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">

        <div className="flex items-center gap-3">
          <Smartphone size={27}/>

          <div>
            <h2 className="font-bold">Receive files</h2>
            <p className="text-xs text-slate-400">
              Connect with another device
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
          placeholder="Ayush's iPhone"
          maxLength={40}
          disabled={busy || connected}
          className="w-full rounded-xl border border-white/10 bg-black px-4 py-3 outline-none focus:border-white/40"
        />

        <label className="mb-2 mt-5 block text-sm">
          Pairing code
        </label>

        <input
          value={code}
          onChange={(event) =>
            setCode(
              event.target.value
                .toUpperCase()
                .replace(/[^A-Z0-9]/g, "")
            )
          }
          placeholder="XXXXXXXX"
          maxLength={8}
          disabled={busy || connected}
          className="w-full rounded-xl border border-white/10 bg-black px-4 py-4 text-center text-xl font-black tracking-[0.25em] outline-none focus:border-white/40"
        />

        {!connected && (
          <button
            onClick={onJoin}
            disabled={busy || !code.trim() || !deviceName.trim()}
            className="mt-5 w-full rounded-xl bg-white py-3.5 font-bold text-black disabled:opacity-40"
          >
            {busy ? "Connecting..." : "Connect to sender"}
          </button>
        )}

      </div>

      {connected && (
        <DeviceCard
          name={senderName}
          role="sender"
          status="connected"
        />
      )}

      <IncomingRequest
        request={incomingRequest}
        onAccept={onAccept}
        onDecline={onDecline}
        busy={busy}
      />

      <TransferProgress
        status={status}
        progress={progress}
      />

      {receivedFiles.length > 0 && (
        <div className="rounded-2xl border border-green-500/20 bg-green-500/5 p-5">

          <h3 className="font-bold text-green-400">
            Received files
          </h3>

          <div className="mt-4 space-y-3">

            {receivedFiles.map((file) => (
              <div
                key={file.id}
                className="flex items-center justify-between gap-3 rounded-xl bg-black/40 p-3"
              >

                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {file.name}
                  </p>

                  <p className="text-xs text-slate-500">
                    {formatBytes(file.size)}
                  </p>
                </div>

                <a
                  href={file.url}
                  download={file.name}
                  className="rounded-lg bg-white p-2 text-black"
                  aria-label={`Download ${file.name}`}
                >
                  <Download size={17}/>
                </a>

              </div>
            ))}

          </div>

        </div>
      )}

    </div>
  );
}
