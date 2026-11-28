
export function createSignalingClient({
  onMessage,
  onStatus,
  onError
}) {
  const protocol =
    window.location.protocol === "https:" ? "wss:" : "ws:";

  const socket = new WebSocket(
    `${protocol}//${window.location.host}/api/drop/ws`
  );

  let heartbeat = null;

  const ready = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.close();
      reject(new Error("Signaling connection timed out"));
    }, 15000);

    socket.addEventListener("open", () => {
      clearTimeout(timeout);
      onStatus?.("connected");
      resolve();
    }, { once: true });

    socket.addEventListener("error", () => {
      clearTimeout(timeout);
      reject(new Error("Unable to connect to Drop signaling"));
    }, { once: true });
  });

  socket.addEventListener("message", (event) => {
    try {
      const message = JSON.parse(event.data);
      onMessage?.(message);
    } catch {
      onError?.(new Error("Invalid signaling message"));
    }
  });

  socket.addEventListener("close", () => {
    clearInterval(heartbeat);
    onStatus?.("disconnected");
  });

  socket.addEventListener("error", () => {
    onError?.(new Error("WebSocket connection error"));
  });

  function send(type, payload = {}) {
    if (socket.readyState !== WebSocket.OPEN) {
      throw new Error("Signaling socket is not connected");
    }

    socket.send(JSON.stringify({
      type,
      ...payload
    }));
  }

  const startHeartbeat = () => {
    clearInterval(heartbeat);

    heartbeat = setInterval(() => {
      if (socket.readyState === WebSocket.OPEN) {
        send("heartbeat");
      }
    }, 20000);
  };

  return {
    ready,
    socket,
    send,
    startHeartbeat,

    close() {
      clearInterval(heartbeat);

      if (
        socket.readyState === WebSocket.OPEN ||
        socket.readyState === WebSocket.CONNECTING
      ) {
        socket.close();
      }
    },

    isConnected() {
      return socket.readyState === WebSocket.OPEN;
    }
  };
}
