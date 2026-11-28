
const CHUNK_SIZE = 64 * 1024;
const HIGH_WATER_MARK = 4 * 1024 * 1024;
const LOW_WATER_MARK = 1024 * 1024;

export const MAX_DROP_FILES = 20;
export const MAX_DROP_BYTES = 512 * 1024 * 1024;

function waitForDrain(channel) {
  if (channel.readyState !== "open") {
    return Promise.reject(new Error("DataChannel closed"));
  }

  if (channel.bufferedAmount <= HIGH_WATER_MARK) {
    return Promise.resolve();
  }

  channel.bufferedAmountLowThreshold = LOW_WATER_MARK;

  return new Promise((resolve, reject) => {
    const cleanup = () => {
      channel.removeEventListener("bufferedamountlow", onLow);
      channel.removeEventListener("close", onClose);
    };

    const onLow = () => {
      cleanup();
      resolve();
    };

    const onClose = () => {
      cleanup();
      reject(new Error("DataChannel closed during transfer"));
    };

    channel.addEventListener("bufferedamountlow", onLow);
    channel.addEventListener("close", onClose);

    if (channel.bufferedAmount <= LOW_WATER_MARK) {
      onLow();
    }
  });
}

// ======================================
// SENDER
// ======================================

export async function sendFiles(
  channel,
  files,
  {
    onProgress = () => {},
    signal
  } = {}
) {
  if (!channel || channel.readyState !== "open") {
    throw new Error("File transfer connection is not ready");
  }

  if (!files.length || files.length > MAX_DROP_FILES) {
    throw new Error(`Select between 1 and ${MAX_DROP_FILES} files`);
  }

  const totalBytes = files.reduce(
    (sum, item) => sum + item.file.size,
    0
  );

  if (totalBytes > MAX_DROP_BYTES) {
    throw new Error("Maximum transfer size is 512MB");
  }

  let sentBytes = 0;

  for (const item of files) {
    if (signal?.aborted) {
      throw new Error("Transfer cancelled");
    }

    const file = item.file;

    channel.send(JSON.stringify({
      type: "file-start",
      id: item.id,
      name: file.name,
      size: file.size,
      mimeType: file.type || "application/octet-stream"
    }));

    for (
      let offset = 0;
      offset < file.size;
      offset += CHUNK_SIZE
    ) {
      if (signal?.aborted) {
        throw new Error("Transfer cancelled");
      }

      await waitForDrain(channel);

      const chunk = await file
        .slice(offset, offset + CHUNK_SIZE)
        .arrayBuffer();

      channel.send(chunk);

      sentBytes += chunk.byteLength;

      onProgress({
        sentBytes,
        totalBytes,
        percentage: Math.floor(
          (sentBytes / totalBytes) * 100
        ),
        fileName: file.name
      });
    }

    channel.send(JSON.stringify({
      type: "file-end",
      id: item.id
    }));
  }

  await waitForDrain(channel);

  channel.send(JSON.stringify({
    type: "transfer-complete"
  }));

  return {
    sentBytes,
    totalBytes
  };
}

// ======================================
// RECEIVER
// ======================================

export function createFileReceiver({
  onProgress = () => {},
  onFile = () => {},
  onComplete = () => {},
  onError = () => {}
} = {}) {
  let currentFile = null;
  let completedFiles = 0;
  let receivedBytes = 0;
  let totalExpectedBytes = 0;

  function handleControlMessage(message) {
    if (message.type === "file-start") {
      if (currentFile) {
        throw new Error("Previous file was not completed");
      }

      if (
        typeof message.id !== "string" ||
        typeof message.name !== "string" ||
        !Number.isSafeInteger(message.size) ||
        message.size <= 0
      ) {
        throw new Error("Invalid incoming file metadata");
      }

      if (message.size > MAX_DROP_BYTES) {
        throw new Error("Incoming file is too large");
      }

      currentFile = {
        id: message.id,
        name: message.name,
        size: message.size,
        mimeType: message.mimeType,
        chunks: [],
        received: 0
      };

      totalExpectedBytes += message.size;

      if (totalExpectedBytes > MAX_DROP_BYTES) {
        throw new Error("Transfer exceeds the 512MB limit");
      }

      if (completedFiles >= MAX_DROP_FILES) {
        throw new Error("Too many files in this transfer");
      }

      return;
    }

    if (message.type === "file-end") {
      if (!currentFile || currentFile.id !== message.id) {
        throw new Error("Invalid file-end message");
      }

      if (currentFile.received !== currentFile.size) {
        throw new Error("Received file size does not match");
      }

      const blob = new Blob(currentFile.chunks, {
        type:
          currentFile.mimeType ||
          "application/octet-stream"
      });

      onFile({
        id: currentFile.id,
        name: currentFile.name,
        size: currentFile.size,
        blob
      });

      currentFile = null;
      completedFiles++;

      return;
    }

    if (message.type === "transfer-complete") {
      if (currentFile) {
        throw new Error("Transfer ended before file completion");
      }

      onComplete({
        receivedBytes,
        totalBytes: totalExpectedBytes,
        fileCount: completedFiles
      });
    }
  }

  async function handleMessage(data) {
    try {
      if (typeof data === "string") {
        handleControlMessage(JSON.parse(data));
        return;
      }

      if (!currentFile) {
        throw new Error("Received file chunk without metadata");
      }

      const buffer =
        data instanceof ArrayBuffer
          ? data
          : await data.arrayBuffer();

      if (
        currentFile.received + buffer.byteLength >
        currentFile.size
      ) {
        throw new Error("Received more data than expected");
      }

      currentFile.chunks.push(buffer);
      currentFile.received += buffer.byteLength;
      receivedBytes += buffer.byteLength;

      onProgress({
        receivedBytes,
        totalBytes: totalExpectedBytes,
        percentage: totalExpectedBytes
          ? Math.min(
              99,
              Math.floor(
                receivedBytes / totalExpectedBytes * 100
              )
            )
          : 0
      });

    } catch (error) {
      onError(error);
      throw error;
    }
  }

  return {
    handleMessage,

    reset() {
      currentFile = null;
      completedFiles = 0;
      receivedBytes = 0;
      totalExpectedBytes = 0;
    }
  };
}
