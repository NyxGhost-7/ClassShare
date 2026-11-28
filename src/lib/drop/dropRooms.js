
import { randomInt } from "node:crypto";

import { redis } from "./redis";

const ROOM_TTL = 30 * 60;

const ALPHABET =
  "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const localRooms =
  globalThis.__classShareDropRooms ||
  (globalThis.__classShareDropRooms = new Map());

function roomKey(code) {
  return `drop:room:${code}`;
}

function receiverKey(code) {
  return `drop:receiver:${code}`;
}

function generateCode() {
  let code = "";

  for (let i = 0; i < 8; i++) {
    code += ALPHABET[randomInt(ALPHABET.length)];
  }

  return code;
}

function remainingTTL(room) {
  return Math.max(
    1,
    Math.ceil(
      (room.expiresAt - Date.now()) / 1000
    )
  );
}

// ======================================
// CREATE ROOM
// ======================================

export async function createDropRoom({
  senderSocketId,
  senderName
}) {
  if (
    !redis &&
    process.env.NODE_ENV === "production"
  ) {
    throw new Error("Redis is required in production");
  }

  for (let attempt = 0; attempt < 10; attempt++) {
    const code = generateCode();

    const room = {
      code,
      senderSocketId,
      senderName,

      receiverSocketId: null,
      receiverName: null,

      status: "waiting",

      manifest: null,
      totalBytes: 0,

      createdAt: Date.now(),
      expiresAt: Date.now() + ROOM_TTL * 1000
    };

    if (redis) {
      const result = await redis.set(
        roomKey(code),
        JSON.stringify(room),
        "EX",
        ROOM_TTL,
        "NX"
      );

      if (result !== "OK") continue;
    } else {
      if (localRooms.has(code)) continue;

      localRooms.set(code, room);
    }

    return room;
  }

  throw new Error("Could not create Drop room");
}

// ======================================
// READ ROOM
// ======================================

export async function getDropRoom(code) {
  if (redis) {
    const value = await redis.get(roomKey(code));

    if (!value) return null;

    try {
      const room = JSON.parse(value);

      if (room.expiresAt <= Date.now()) {
        await deleteDropRoom(code);
        return null;
      }

      return room;
    } catch {
      return null;
    }
  }

  const room = localRooms.get(code);

  if (!room || room.expiresAt <= Date.now()) {
    localRooms.delete(code);
    return null;
  }

  return room;
}

// ======================================
// SAVE ROOM
// ======================================

export async function saveDropRoom(room) {
  room.expiresAt = Date.now() + ROOM_TTL * 1000;

  if (redis) {
    await redis.set(
      roomKey(room.code),
      JSON.stringify(room),
      "EX",
      remainingTTL(room)
    );
  } else {
    localRooms.set(room.code, room);
  }

  return room;
}

// ======================================
// CLAIM RECEIVER
// ======================================

export async function claimDropReceiver(
  code,
  socketId
) {
  const room = await getDropRoom(code);

  if (!room) {
    throw new Error("Drop session not found");
  }

  if (
    room.status !== "waiting" ||
    room.receiverSocketId
  ) {
    throw new Error("Drop session already occupied");
  }

  if (redis) {
    const claimed = await redis.set(
      receiverKey(code),
      socketId,
      "EX",
      remainingTTL(room),
      "NX"
    );

    if (claimed !== "OK") {
      throw new Error("Another device already joined");
    }
  }

  try {
    room.receiverSocketId = socketId;
    room.status = "paired";

    await saveDropRoom(room);

    return room;
  } catch (error) {
    await releaseDropReceiver(code, socketId);
    throw error;
  }
}

// ======================================
// RELEASE RECEIVER
// ======================================

export async function releaseDropReceiver(
  code,
  socketId
) {
  const room = await getDropRoom(code);

  if (!room) return;

  if (room.receiverSocketId !== socketId) return;

  if (redis) {
    const current = await redis.get(receiverKey(code));

    if (current === socketId) {
      await redis.del(receiverKey(code));
    }
  }

  room.receiverSocketId = null;
  room.receiverName = null;
  room.manifest = null;
  room.totalBytes = 0;
  room.status = "waiting";

  await saveDropRoom(room);
}

// ======================================
// DELETE ROOM
// ======================================

export async function deleteDropRoom(code) {
  if (redis) {
    await redis.del(
      roomKey(code),
      receiverKey(code)
    );
  } else {
    localRooms.delete(code);
  }
}

// ======================================
// TOUCH ROOM
// ======================================

export async function touchDropRoom(code) {
  const room = await getDropRoom(code);

  if (!room) return null;

  return saveDropRoom(room);
}
