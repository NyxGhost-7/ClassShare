
export async function fetchIceServers() {
  const response = await fetch("/api/drop/ice", {
    cache: "no-store"
  });

  const data = await response.json();

  if (!response.ok || !data.iceServers?.length) {
    throw new Error(
      data.message || "TURN credentials unavailable"
    );
  }

  const hasTurn = data.iceServers.some((server) => {
    const urls = Array.isArray(server.urls)
      ? server.urls
      : [server.urls];

    return urls.some((url) =>
      /^turns?:/i.test(url)
    );
  });

  if (!hasTurn) {
    throw new Error("No TURN server credentials provided");
  }

  return data.iceServers;
}

export function createDropPeer({
  role,
  iceServers,
  onCandidate,
  onDataChannel,
  onConnectionState
}) {
  const peer = new RTCPeerConnection({
    iceServers,

    // Enforce TURN relay-only transport
    iceTransportPolicy: "relay",

    bundlePolicy: "max-bundle"
  });

  let channel = null;

  const pendingCandidates = [];

  function attachChannel(dataChannel) {
    channel = dataChannel;
    channel.binaryType = "arraybuffer";

    onDataChannel?.(channel);
  }

  if (role === "sender") {
    attachChannel(
      peer.createDataChannel(
        "classshare-drop",
        {
          ordered: true
        }
      )
    );
  } else {
    peer.ondatachannel = (event) => {
      attachChannel(event.channel);
    };
  }

  peer.onicecandidate = (event) => {
    if (event.candidate) {
      onCandidate?.(event.candidate.toJSON());
    }
  };

  peer.onconnectionstatechange = () => {
    onConnectionState?.(peer.connectionState);
  };

  peer.oniceconnectionstatechange = () => {
    console.log(
      "[DROP ICE]",
      peer.iceConnectionState
    );
  };

  async function addRemoteCandidate(candidate) {
    if (!candidate) return;

    const iceCandidate =
      new RTCIceCandidate(candidate);

    if (!peer.remoteDescription) {
      pendingCandidates.push(iceCandidate);
      return;
    }

    await peer.addIceCandidate(iceCandidate);
  }

  async function flushCandidates() {
    while (pendingCandidates.length) {
      const candidate = pendingCandidates.shift();

      await peer.addIceCandidate(candidate);
    }
  }

  async function createOffer() {
    if (role !== "sender") {
      throw new Error("Only sender can create offer");
    }

    const offer = await peer.createOffer();

    await peer.setLocalDescription(offer);

    return peer.localDescription;
  }

  async function acceptOffer(offer) {
    if (role !== "receiver") {
      throw new Error("Only receiver can accept an offer");
    }

    await peer.setRemoteDescription(offer);

    await flushCandidates();

    const answer = await peer.createAnswer();

    await peer.setLocalDescription(answer);

    return peer.localDescription;
  }

  async function acceptAnswer(answer) {
    await peer.setRemoteDescription(answer);

    await flushCandidates();
  }

  function close() {
    try {
      channel?.close();
      peer.close();
    } catch {
      // Already closed
    }
  }

  return {
    peer,

    get channel() {
      return channel;
    },

    createOffer,
    acceptOffer,
    acceptAnswer,
    addRemoteCandidate,
    close
  };
}
