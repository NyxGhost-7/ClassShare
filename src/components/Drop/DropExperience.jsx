
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowLeftRight, ShieldCheck } from "lucide-react";

import Navbar from "../Navbar";

import DropSender from "./DropSender";
import DropReceiver from "./DropReceiver";

import { createSignalingClient } from "../../lib/drop/signaling";
import {
  createDropPeer,
  fetchIceServers
} from "../../lib/drop/webrtc";

import {
  createFileReceiver,
  sendFiles
} from "../../lib/drop/fileTransfer";

export default function DropExperience({
  initialCode = ""
}) {
  const [mode, setMode] = useState(
    initialCode ? "receive" : "send"
  );

  const [role, setRole] = useState(null);

  const [deviceName, setDeviceName] = useState("");
  const [roomCode, setRoomCode] = useState(initialCode.toUpperCase());
  const [receiverCode, setReceiverCode] = useState(initialCode.toUpperCase());

  const [receiverName, setReceiverName] = useState("");
  const [senderName, setSenderName] = useState("");

  const [files, setFiles] = useState([]);
  const [incomingRequest, setIncomingRequest] = useState(null);
  const [receivedFiles, setReceivedFiles] = useState([]);

  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [status, setStatus] = useState("idle");
  const [progress, setProgress] = useState(0);

  const signalRef = useRef(null);
  const peerRef = useRef(null);
  const receiverRef = useRef(null);

  const activeSendRef = useRef(false);
  const abortRef = useRef(null);

  const handlerRef = useRef(null);
  const receivedUrlsRef = useRef([]);

  useEffect(() => {
    setDeviceName(
      `${/iPhone|Android/i.test(navigator.userAgent) ? "Mobile" : "Computer"} Device`
    );

    return () => {
      abortRef.current?.abort();
      peerRef.current?.close();
      signalRef.current?.close();

      receivedUrlsRef.current.forEach((url) => {
        URL.revokeObjectURL(url);
      });
    };
  }, []);

  // ======================================
  // COMMON HELPERS
  // ======================================

  function sendSignal(type, payload = {}) {
    if (!signalRef.current) {
      throw new Error("Signaling is not connected");
    }

    signalRef.current.send(type, payload);
  }

  function addFiles(incoming) {
    setError("");

    setFiles((previous) => [
      ...previous,
      ...Array.from(incoming).map((file) => ({
        id: crypto.randomUUID(),
        file
      }))
    ]);
  }

  function removeFile(id) {
    setFiles((previous) =>
      previous.filter((item) => item.id !== id)
    );
  }

  // ======================================
  // RECEIVER DATA CHANNEL
  // ======================================

  function setupReceiverChannel(channel) {
    receiverRef.current = createFileReceiver({
      onFile: ({ id, name, size, blob }) => {
        const url = URL.createObjectURL(blob);

        receivedUrlsRef.current.push(url);

        setReceivedFiles((previous) => [
          ...previous,
          { id, name, size, url }
        ]);
      },

      onProgress: (data) => {
        setProgress(data.percentage);
        setStatus("transferring");
      },

      onComplete: () => {
        setProgress(100);
        setStatus("completed");
      },

      onError: (err) => {
        setError(err.message);
        setStatus("failed");
      }
    });

    channel.onmessage = (event) => {
      void receiverRef.current
        .handleMessage(event.data)
        .catch((err) => {
          console.error("[DROP RECEIVE]", err);
        });
    };

    channel.onopen = () => {
      setStatus("connected");
    };

    channel.onerror = () => {
      setStatus("failed");
      setError("DataChannel error");
    };
  }

  // ======================================
  // SENDER DATA CHANNEL
  // ======================================

  function setupSenderChannel(channel) {
    channel.bufferedAmountLowThreshold =
      1024 * 1024;

    channel.onopen = async () => {
      if (activeSendRef.current) return;

      activeSendRef.current = true;
      setStatus("transferring");

      try {
        abortRef.current = new AbortController();

        await sendFiles(channel, files, {
          signal: abortRef.current.signal,

          onProgress: (data) => {
            setProgress(data.percentage);
          }
        });

        setProgress(100);
        setStatus("completed");

      } catch (err) {
        setError(err.message);
        setStatus("failed");

      } finally {
        activeSendRef.current = false;
      }
    };

    channel.onerror = () => {
      setStatus("failed");
      setError("DataChannel error");
    };
  }

  // ======================================
  // CREATE PEER
  // ======================================

  async function preparePeer(peerRole) {
    const iceServers = await fetchIceServers();

    const peer = createDropPeer({
      role: peerRole,
      iceServers,

      onCandidate: (candidate) => {
        try {
          sendSignal("rtc-ice", { candidate });
        } catch (err) {
          console.error("ICE SIGNAL:", err);
        }
      },

      onConnectionState: (state) => {
        console.log("[DROP CONNECTION]", state);

        if (state === "connected") {
          setStatus("connected");
        }

        if (state === "failed") {
          setStatus("failed");
          setError("WebRTC connection failed");
        }

        if (state === "disconnected") {
          setStatus("disconnected");
        }
      },

      onDataChannel: (channel) => {
        if (peerRole === "sender") {
          setupSenderChannel(channel);
        } else {
          setupReceiverChannel(channel);
        }
      }
    });

    peerRef.current?.close();
    peerRef.current = peer;

    return peer;
  }

  // ======================================
  // SERVER EVENTS
  // ======================================

  const handleServerMessage = useCallback(async (message) => {
    switch (message.type) {

      case "room-created": {
        setRoomCode(message.code);
        setRole("sender");
        setStatus("waiting");
        break;
      }

      case "room-joined": {
        setRoomCode(message.code);
        setSenderName(message.senderName);
        setRole("receiver");
        setConnected(true);
        setStatus("waiting");
        break;
      }

      case "incoming-device": {
        setReceiverName(message.receiverName);
        setConnected(true);
        break;
      }

      case "incoming-transfer": {
        setIncomingRequest(message);
        setProgress(0);
        setStatus("approval");
        break;
      }

      case "transfer-accepted": {
        setBusy(true);

        try {
          const peer = await preparePeer("sender");

          const offer = await peer.createOffer();

          sendSignal("rtc-offer", { sdp: offer });

          setStatus("connecting");

        } catch (err) {
          setError(err.message);
          setStatus("failed");
        } finally {
          setBusy(false);
        }

        break;
      }

      case "transfer-declined": {
        setStatus("declined");
        setError("Receiver declined the transfer");
        break;
      }

      case "rtc-offer": {
        const peer = peerRef.current;

        if (!peer) {
          throw new Error("Receiver peer not initialized");
        }

        const answer = await peer.acceptOffer(message.sdp);

        sendSignal("rtc-answer", { sdp: answer });

        setStatus("connecting");
        break;
      }

      case "rtc-answer": {
        await peerRef.current?.acceptAnswer(message.sdp);
        break;
      }

      case "rtc-ice": {
        await peerRef.current?.addRemoteCandidate(
          message.candidate
        );
        break;
      }

      case "receiver-disconnected":
        setReceiverName("");
        setConnected(false);
        setStatus("disconnected");
        setError("Receiver disconnected");
        break;

      case "room-closed":
        setConnected(false);
        setStatus("disconnected");
        setError("Sender closed the Drop session");
        break;

      case "error":
        setError(message.message);
        break;

      default:
        console.log("[DROP EVENT]", message);
    }
  }, [files]);

  handlerRef.current = handleServerMessage;

  // ======================================
  // CONNECT SIGNALING
  // ======================================

  async function connectSignaling() {
    if (signalRef.current?.isConnected()) {
      return signalRef.current;
    }

    const client = createSignalingClient({
      onMessage: (message) => {
        void handlerRef.current?.(message).catch((err) => {
          console.error("[DROP SIGNAL]", err);
          setError(err.message);
        });
      },

      onStatus: (value) => {
        setConnected(value === "connected");
      },

      onError: (err) => {
        setError(err.message);
      }
    });

    signalRef.current = client;

    await client.ready;

    client.startHeartbeat();

    return client;
  }

  // ======================================
  // CREATE ROOM
  // ======================================

  async function createRoom() {
    setError("");

    if (!deviceName.trim() || !files.length) {
      setError("Enter a device name and select files");
      return;
    }

    setBusy(true);

    try {
      await connectSignaling();

      sendSignal("create-room", {
        displayName: deviceName.trim()
      });

    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  // ======================================
  // JOIN ROOM
  // ======================================

  async function joinRoom() {
    setError("");

    if (!deviceName.trim() || !receiverCode.trim()) {
      setError("Device name and Drop code are required");
      return;
    }

    setBusy(true);

    try {
      await connectSignaling();

      sendSignal("join-room", {
        code: receiverCode.trim(),
        displayName: deviceName.trim()
      });

    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  // ======================================
  // OFFER FILES
  // ======================================

  function offerFiles() {
    try {
      if (!connected || !receiverName) {
        throw new Error("Receiver is not connected");
      }

      const manifest = files.map((item) => ({
        id: item.id,
        name: item.file.name,
        size: item.file.size,
        type: item.file.type
      }));

      sendSignal("offer-files", {
        files: manifest
      });

      setStatus("approval");
      setError("");

    } catch (err) {
      setError(err.message);
    }
  }

  // ======================================
  // ACCEPT TRANSFER
  // ======================================

  async function acceptTransfer() {
    setBusy(true);
    setError("");

    try {
      receiverRef.current?.reset();

      setReceivedFiles([]);
      setProgress(0);

      await preparePeer("receiver");

      sendSignal("accept-transfer");

      setIncomingRequest(null);
      setStatus("connecting");

    } catch (err) {
      peerRef.current?.close();
      peerRef.current = null;

      setError(err.message);
      setStatus("failed");

    } finally {
      setBusy(false);
    }
  }

  // ======================================
  // DECLINE
  // ======================================

  function declineTransfer() {
    try {
      sendSignal("decline-transfer");
    } catch (err) {
      setError(err.message);
    }

    setIncomingRequest(null);
    setStatus("declined");
  }

  // ======================================
  // COPY INVITATION
  // ======================================

  async function copyInvitation() {
    try {
      const link =
        `${window.location.origin}/drop/${roomCode}`;

      await navigator.clipboard.writeText(link);

      setError("");
    } catch {
      setError("Unable to copy the invitation link");
    }
  }

  // ======================================
  // UI
  // ======================================

  return (
    <div className="min-h-screen bg-black text-white">

      <Navbar/>

      <main className="mx-auto max-w-3xl px-5 py-10">

        <div className="mb-8">

          <div className="flex items-center gap-2 text-sm text-slate-400">
            <ArrowLeftRight size={17}/>
            CLASSSHARE / DROP
          </div>

          <h1 className="mt-4 text-4xl font-black tracking-tight">
            Your files. Your devices.
          </h1>

          <p className="mt-2 text-sm text-slate-400">
            Share directly across the internet.
          </p>

        </div>

        <div className="mb-6 flex items-center gap-2 rounded-xl border border-green-500/20 bg-green-500/5 p-3 text-xs text-green-300">
          <ShieldCheck size={17}/>
          WebRTC encrypted transfer · TURN relay only
        </div>

        {!role && (
          <div className="mb-5 grid grid-cols-2 gap-3">

            <button
              onClick={() => setMode("send")}
              className={`rounded-xl border py-3 font-semibold ${
                mode === "send"
                  ? "border-white bg-white text-black"
                  : "border-white/10 bg-white/5 text-slate-400"
              }`}
            >
              Send
            </button>

            <button
              onClick={() => setMode("receive")}
              className={`rounded-xl border py-3 font-semibold ${
                mode === "receive"
                  ? "border-white bg-white text-black"
                  : "border-white/10 bg-white/5 text-slate-400"
              }`}
            >
              Receive
            </button>

          </div>
        )}

        {mode === "send" && role !== "receiver" && (
          <DropSender
            deviceName={deviceName}
            setDeviceName={setDeviceName}
            files={files}
            onAddFiles={addFiles}
            onRemoveFile={removeFile}
            roomCode={roomCode}
            receiverName={receiverName}
            status={status}
            progress={progress}
            busy={busy}
            onCreate={createRoom}
            onSend={offerFiles}
            onCopy={copyInvitation}
          />
        )}

        {mode === "receive" && role !== "sender" && (
          <DropReceiver
            deviceName={deviceName}
            setDeviceName={setDeviceName}
            code={receiverCode}
            setCode={setReceiverCode}
            senderName={senderName}
            connected={role === "receiver"}
            incomingRequest={incomingRequest}
            receivedFiles={receivedFiles}
            status={status}
            progress={progress}
            busy={busy}
            onJoin={joinRoom}
            onAccept={acceptTransfer}
            onDecline={declineTransfer}
          />
        )}

        {error && (
          <div className="mt-5 flex items-start gap-2 rounded-xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-300">
            <AlertCircle size={17}/>
            {error}
          </div>
        )}

        <div className="mt-8 flex items-center justify-center gap-2 text-xs text-slate-500">
          <span className={`h-2 w-2 rounded-full ${
            signalRef.current?.isConnected()
              ? "bg-green-400"
              : "bg-slate-600"
          }`}/>
          {signalRef.current?.isConnected()
            ? "Signaling connected"
            : "Waiting for signaling"}
        </div>

      </main>
    </div>
  );
}
