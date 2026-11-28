
import { redis } from "./redis";

import {
  createDropRoom,
  getDropRoom,
  saveDropRoom,
  claimDropReceiver,
  releaseDropReceiver,
  deleteDropRoom
} from "./dropRooms";

const SIGNAL_STREAM = "drop:signals:v1";
const MAX_MESSAGE_BYTES = 256 * 1024;
const MAX_FILES = 20;
const MAX_TOTAL_BYTES = 512 * 1024 * 1024;

const state =
  globalThis.__classShareDropHub ||
  (globalThis.__classShareDropHub = {
    sockets: new Map(),
    sessions: new Map(),
    reader: null,
    readerRunning: false,
    cursor: "0-0"
  });

// ======================================
// SOCKET HELPERS
// ======================================

function send(ws, payload) {
  if (ws?.readyState !== 1) return false;

  try {
    ws.send(JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

function sendError(ws, message) {
  send(ws, {
    type: "error",
    message
  });
}

// ======================================
// REDIS STREAM READER
// ======================================

async function startStreamReader() {
  if (!redis || state.readerRunning) return;

  // Set synchronously before awaiting anything.
  state.readerRunning = true;

  const reader = redis.duplicate();

  state.reader = reader;

  void (async () => {
    try {
      while (
        state.readerRunning &&
        state.reader === reader &&
        state.sockets.size > 0
      ) {
        try {
          const result = await reader.xread(
            "BLOCK",
            5000,
            "COUNT",
            100,
            "STREAMS",
            SIGNAL_STREAM,
            state.cursor
          );

          if (!result) continue;

          for (const [, entries] of result) {
            for (const [id, fields] of entries) {
              state.cursor = id;

              const event = {};

              for (let i = 0; i < fields.length; i += 2) {
                event[fields[i]] = fields[i + 1];
              }

              if (!event.to || !event.data) continue;

              const target = state.sockets.get(event.to);

              if (!target || target.readyState !== 1) {
                continue;
              }

              try {
                send(target, JSON.parse(event.data));
              } catch (error) {
                console.error(
                  "[DROP STREAM MESSAGE]",
                  error.message
                );
              }
            }
          }

        } catch (error) {
          if (!state.readerRunning) break;

          console.error(
            "[DROP STREAM ERROR]",
            error.message
          );

          await new Promise((resolve) =>
            setTimeout(resolve, 500)
          );
        }
      }

    } finally {
      if (state.reader === reader) {
        state.reader = null;
        state.readerRunning = false;
      }

      reader.disconnect();
    }
  })();
}

function stopStreamReader() {
  state.readerRunning = false;

  if (state.reader) {
    state.reader.disconnect();
    state.reader = null;
  }
}

// ======================================
// DELIVER TO SOCKET
// ======================================

async function sendToSocket(socketId, payload) {
  const localSocket = state.sockets.get(socketId);

  if (localSocket?.readyState === 1) {
    send(localSocket, payload);
    return;
  }

  if (!redis) {
    throw new Error(
      "Cross-instance signaling requires Redis"
    );
  }

  await redis.xadd(
    SIGNAL_STREAM,
    "MAXLEN",
    "~",
    10000,
    "*",
    "to",
    socketId,
    "data",
    JSON.stringify(payload)
  );

  await redis.expire(SIGNAL_STREAM, 600);
}

// ======================================
// FILE MANIFEST VALIDATION
// ======================================

function validateManifest(files) {
  if (
    !Array.isArray(files) ||
    files.length < 1 ||
    files.length > MAX_FILES
  ) {
    throw new Error(
      `Select between 1 and ${MAX_FILES} files`
    );
  }

  const ids = new Set();
  let totalBytes = 0;

  const manifest = files.map((file) => {
    if (
      !file ||
      typeof file.id !== "string" ||
      !/^[a-zA-Z0-9_-]{1,64}$/.test(file.id) ||
      ids.has(file.id) ||
      typeof file.name !== "string" ||
      !file.name.trim() ||
      !Number.isSafeInteger(file.size) ||
      file.size <= 0 ||
      file.size > MAX_TOTAL_BYTES
    ) {
      throw new Error("Invalid file information");
    }

    ids.add(file.id);

    totalBytes += file.size;

    if (totalBytes > MAX_TOTAL_BYTES) {
      throw new Error("Maximum transfer size is 512MB");
    }

    return {
      id: file.id,
      name: file.name.slice(0, 255),
      size: file.size,
      type:
        typeof file.type === "string"
          ? file.type.slice(0, 120)
          : "application/octet-stream"
    };
  });

  return {
    manifest,
    totalBytes
  };
}

// ======================================
// CREATE SENDER ROOM
// ======================================

async function handleCreateRoom(session, event) {
  if (session.roomCode) {
    throw new Error("This device already has a Drop session");
  }

  const senderName = String(
    event.displayName || ""
  ).trim().slice(0, 40);

  if (!senderName) {
    throw new Error("Device name is required");
  }

  const room = await createDropRoom({
    senderSocketId: session.socketId,
    senderName
  });

  session.role = "sender";
  session.roomCode = room.code;
  session.displayName = senderName;

  send(session.ws, {
    type: "room-created",
    code: room.code,
    expiresAt: room.expiresAt
  });
}

// ======================================
// JOIN RECEIVER
// ======================================

async function handleJoinRoom(session, event) {
  if (session.roomCode) {
    throw new Error("This device already has a session");
  }

  const code = String(event.code || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");

  if (!/^[A-HJ-NP-Z2-9]{8}$/.test(code)) {
    throw new Error("Invalid Drop code");
  }

  const displayName = String(
    event.displayName || ""
  ).trim().slice(0, 40);

  if (!displayName) {
    throw new Error("Device name is required");
  }

  const room = await claimDropReceiver(
    code,
    session.socketId
  );

  room.receiverName = displayName;

  await saveDropRoom(room);

  session.role = "receiver";
  session.roomCode = code;
  session.displayName = displayName;

  send(session.ws, {
    type: "room-joined",
    code,
    senderName: room.senderName
  });

  await sendToSocket(room.senderSocketId, {
    type: "incoming-device",
    receiverName: displayName
  });
}

// ======================================
// OFFER FILES
// ======================================

async function handleOfferFiles(session, event) {
  if (session.role !== "sender") {
    throw new Error("Only sender can offer files");
  }

  const room = await getDropRoom(session.roomCode);

  if (!room?.receiverSocketId) {
    throw new Error("No receiver connected");
  }

  if (room.status !== "paired") {
    throw new Error("Room is not ready for a new transfer");
  }

  const { manifest, totalBytes } =
    validateManifest(event.files);

  room.manifest = manifest;
  room.totalBytes = totalBytes;
  room.status = "approval";

  await saveDropRoom(room);

  await sendToSocket(room.receiverSocketId, {
    type: "incoming-transfer",
    senderName: room.senderName,
    files: manifest,
    totalBytes
  });
}

// ======================================
// ACCEPT / DECLINE
// ======================================

async function handleTransferDecision(session, event) {
  if (session.role !== "receiver") {
    throw new Error("Only receiver can respond");
  }

  const room = await getDropRoom(session.roomCode);

  if (!room?.manifest || room.status !== "approval") {
    throw new Error("No pending transfer request");
  }

  if (event.type === "accept-transfer") {
    room.status = "accepted";

    await saveDropRoom(room);

    await sendToSocket(room.senderSocketId, {
      type: "transfer-accepted"
    });

  } else {
    room.status = "paired";
    room.manifest = null;
    room.totalBytes = 0;

    await saveDropRoom(room);

    await sendToSocket(room.senderSocketId, {
      type: "transfer-declined"
    });
  }
}

// ======================================
// WEBRTC SIGNAL ROUTING
// ======================================

async function handleRtcMessage(session, event) {
  const room = await getDropRoom(session.roomCode);

  if (!room || room.status !== "accepted") {
    throw new Error("Transfer has not been accepted");
  }

  const isOffer = event.type === "rtc-offer";
  const isAnswer = event.type === "rtc-answer";
  const isIce = event.type === "rtc-ice";

  if (
    isOffer &&
    session.role !== "sender"
  ) {
    throw new Error("Only sender can create offer");
  }

  if (
    isAnswer &&
    session.role !== "receiver"
  ) {
    throw new Error("Only receiver can create answer");
  }

  if (
    !isIce &&
    (!event.sdp || typeof event.sdp !== "object")
  ) {
    throw new Error("Invalid WebRTC description");
  }

  const targetSocket =
    session.role === "sender"
      ? room.receiverSocketId
      : room.senderSocketId;

  if (!targetSocket) {
    throw new Error("Peer is not connected");
  }

  await sendToSocket(targetSocket, {
    type: event.type,
    sdp: event.sdp,
    candidate: event.candidate
  });
}

// ======================================
// EVENT ROUTER
// ======================================

async function handleEvent(session, event) {
  switch (event.type) {
    case "create-room":
      await handleCreateRoom(session, event);
      break;

    case "join-room":
      await handleJoinRoom(session, event);
      break;

    case "offer-files":
      await handleOfferFiles(session, event);
      break;

    case "accept-transfer":
    case "decline-transfer":
      await handleTransferDecision(session, event);
      break;

    case "rtc-offer":
    case "rtc-answer":
    case "rtc-ice":
      await handleRtcMessage(session, event);
      break;

    case "heartbeat": {
      if (session.roomCode) {
        const room = await getDropRoom(session.roomCode);

        if (room) {
          await saveDropRoom(room);
        }
      }

      send(session.ws, {
        type: "heartbeat-ack"
      });

      break;
    }

    case "leave-room":
      await cleanupSession(session);
      break;

    default:
      throw new Error("Unknown signaling event");
  }
}

// ======================================
// DISCONNECT CLEANUP
// ======================================

async function cleanupSession(session) {
  if (session.cleaned) return;

  session.cleaned = true;

  if (!session.roomCode) return;

  const room = await getDropRoom(session.roomCode);

  if (!room) return;

  if (
    session.role === "sender" &&
    room.senderSocketId === session.socketId
  ) {
    if (room.receiverSocketId) {
      await sendToSocket(room.receiverSocketId, {
        type: "room-closed"
      });
    }

    await deleteDropRoom(room.code);

  } else if (
    session.role === "receiver" &&
    room.receiverSocketId === session.socketId
  ) {
    await releaseDropReceiver(
      room.code,
      session.socketId
    );

    await sendToSocket(room.senderSocketId, {
      type: "receiver-disconnected"
    });
  }
}

// ======================================
// ATTACH SOCKET
// ======================================

export function attachDropSocket(ws) {
  const cryptoId =
    globalThis.crypto?.randomUUID?.() ||
    `${Date.now()}-${Math.random()}`;

  const session = {
    socketId: cryptoId,
    ws,
    role: null,
    roomCode: null,
    displayName: null,
    cleaned: false
  };

  state.sockets.set(session.socketId, ws);

  // Start cross-instance reader.
  void startStreamReader();

  // Register message listener immediately.
  ws.on("message", (data) => {
    const messageText = data.toString();

    if (
      Buffer.byteLength(messageText) >
      MAX_MESSAGE_BYTES
    ) {
      sendError(ws, "Signaling message is too large");
      return;
    }

    let event;

    try {
      event = JSON.parse(messageText);
    } catch {
      sendError(ws, "Invalid message format");
      return;
    }

    void handleEvent(session, event).catch((error) => {
      console.error("[DROP EVENT ERROR]", error.message);
      sendError(ws, error.message);
    });
  });

  const unregister = () => {
    if (session.cleaned) return;

    state.sockets.delete(session.socketId);

    void cleanupSession(session).catch((error) => {
      console.error("[DROP CLEANUP]", error.message);
    });

    if (state.sockets.size === 0) {
      stopStreamReader();
    }
  };

  ws.on("close", unregister);
  ws.on("error", unregister);
}
