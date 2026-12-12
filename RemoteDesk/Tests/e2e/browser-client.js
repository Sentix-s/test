// Reference RemoteDesk client running in Chromium (same libwebrtc as flutter_webrtc on iOS).
// Implements the protocol in Documentation/PROTOCOL.md; used by run-e2e.mjs.
/* global nacl */
(function () {
  const enc = new TextEncoder();
  const b64u = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64u = (s) => {
    s = s.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  };
  const normFp = (fp) => {
    const [alg, hex] = fp.trim().split(/\s+/, 2);
    return alg.toLowerCase() + ' ' + hex.toUpperCase();
  };
  const extractFp = (sdp) => {
    const m = /a=fingerprint:([^\r\n]+)/i.exec(sdp);
    return m ? normFp(m[1]) : null;
  };
  const transcript = (role, hostNonce, clientNonce, hostFp, clientFp, hostKey, clientKey) =>
    ['RemoteDesk-v1-auth', role, hostNonce, clientNonce, normFp(hostFp), normFp(clientFp), hostKey, clientKey].join('|');

  async function sha256(text) {
    return new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(text)));
  }
  async function sas(hostKey, clientKey, hostFp, clientFp) {
    const h = await sha256(['RemoteDesk-v1-sas', hostKey, clientKey, normFp(hostFp), normFp(clientFp)].join('|'));
    const v = ((h[0] << 24) >>> 0) + (h[1] << 16) + (h[2] << 8) + h[3];
    return String(v % 1000000).padStart(6, '0');
  }

  // Persisted across sessions of the same page (simulates the phone's Keychain).
  let keyPair = null;
  function identity() {
    if (!keyPair) keyPair = nacl.sign.keyPair();
    return keyPair;
  }

  /**
   * Runs one session. opts: { url, mode: 'lan'|'internet', hostId?, tamper?: bool, onLog }
   * Returns a controller with send(), stats(), close() and the auth results.
   */
  window.rdConnect = async function rdConnect(opts) {
    const log = (...a) => (opts.onLog || console.log)('[client]', ...a);
    const kp = identity();
    const clientKey = b64u(kp.publicKey);
    const ws = new WebSocket(opts.url);
    let sessionId = null;
    let seq = 0;
    const result = { events: [], authPending: false, sas: null, hostSas: null, hostInfo: null, hostStats: [], denied: null, ended: null };
    let pc = null;
    let dc = null;
    let offerSdp = null;
    let answerSdp = null;
    let hostNonce = null;
    const clientNonce = b64u(nacl.randomBytes(32));
    const pendingIce = [];
    let resolveAuth, rejectAuth;
    const authDone = new Promise((res, rej) => { resolveAuth = res; rejectAuth = rej; });
    let resolveVideo;
    const videoReady = new Promise((res) => { resolveVideo = res; });

    const sendSignal = (msg) => {
      if (opts.mode === 'internet') ws.send(JSON.stringify({ type: 'relay', sessionId, payload: msg }));
      else ws.send(JSON.stringify(msg));
    };
    const sendControl = (msg) => {
      seq += 1;
      dc.send(JSON.stringify({ ...msg, seq }));
      return seq;
    };

    async function onSession(msg) {
      switch (msg.type) {
        case 'offer': {
          offerSdp = msg.sdp;
          pc = new RTCPeerConnection({ iceServers: opts.iceServers || [] });
          pc.onicecandidate = (e) => {
            if (e.candidate && e.candidate.candidate)
              sendSignal({ type: 'ice', candidate: e.candidate.candidate, sdpMid: e.candidate.sdpMid, sdpMLineIndex: e.candidate.sdpMLineIndex });
          };
          pc.ontrack = (e) => {
            const v = document.getElementById('v');
            v.srcObject = e.streams[0] || new MediaStream([e.track]);
            v.play().catch(() => {});
            resolveVideo();
          };
          pc.ondatachannel = (e) => {
            dc = e.channel;
            dc.onopen = () => {
              log('control open');
              sendControl({ type: 'auth-hello', protocol: 1, clientKey, clientName: 'E2E Chromium', clientNonce });
            };
            dc.onmessage = (ev) => onControl(JSON.parse(ev.data)).catch((err) => { log('control error', err.message); rejectAuth(err); });
            dc.onclose = () => { result.ended = result.ended || 'dc-closed'; };
          };
          await pc.setRemoteDescription({ type: 'offer', sdp: msg.sdp });
          for (const c of pendingIce.splice(0)) await pc.addIceCandidate(c).catch(() => {});
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          answerSdp = pc.localDescription.sdp;
          sendSignal({ type: 'answer', sdp: answerSdp });
          break;
        }
        case 'ice': {
          const c = { candidate: msg.candidate, sdpMid: msg.sdpMid, sdpMLineIndex: msg.sdpMLineIndex };
          if (pc && pc.remoteDescription) await pc.addIceCandidate(c).catch((e) => log('ice err', e.message));
          else pendingIce.push(c);
          break;
        }
        case 'session-reject':
          result.denied = 'rejected:' + msg.reason;
          rejectAuth(new Error(result.denied));
          break;
        case 'bye':
          result.ended = result.ended || 'bye:' + msg.reason;
          break;
      }
    }

    async function onControl(msg) {
      result.events.push(msg.type);
      switch (msg.type) {
        case 'auth-challenge': {
          const hostFp = extractFp(offerSdp);
          const clientFp = extractFp(answerSdp);
          if (opts.expectedHostKey && opts.expectedHostKey !== msg.hostKey) {
            rejectAuth(new Error('host key mismatch'));
            return;
          }
          const ok = nacl.sign.detached.verify(
            enc.encode(transcript('host', msg.hostNonce, clientNonce, hostFp, clientFp, msg.hostKey, clientKey)),
            unb64u(msg.signature), unb64u(msg.hostKey));
          if (!ok) { rejectAuth(new Error('host signature invalid')); return; }
          hostNonce = msg.hostNonce;
          result.hostKey = msg.hostKey;
          result.hostId = msg.hostId;
          result.sas = await sas(msg.hostKey, clientKey, hostFp, clientFp);
          // A tampering signaling server would make the client sign other fingerprints.
          const signedHostFp = opts.tamper ? hostFp.replace(/[0-9A-F]{2}$/, '00') : hostFp;
          const sig = nacl.sign.detached(enc.encode(transcript('client', hostNonce, clientNonce, signedHostFp, clientFp, msg.hostKey, clientKey)), kp.secretKey);
          sendControl({ type: 'auth-response', signature: b64u(sig) });
          break;
        }
        case 'auth-pending': result.authPending = true; break;
        case 'auth-ok': resolveAuth(); break;
        case 'auth-denied': result.denied = msg.reason; rejectAuth(new Error('denied: ' + msg.reason)); break;
        case 'host-info': result.hostInfo = msg; break;
        case 'host-stats': result.hostStats.push(msg); break;
        case 'session-end': result.ended = msg.reason; break;
      }
    }

    ws.onmessage = (ev) => onWs(ev).catch((err) => { log('signal error', err.message); rejectAuth(err); });
    async function onWs(ev) {
      const msg = JSON.parse(ev.data);
      if (opts.mode === 'internet') {
        switch (msg.type) {
          case 'challenge': {
            const sig = nacl.sign.detached(enc.encode(['RemoteDesk-v1-signal', msg.nonce, 'client'].join('|')), kp.secretKey);
            ws.send(JSON.stringify({ type: 'hello', publicKey: clientKey, signature: b64u(sig), accessKey: opts.accessKey || null }));
            return;
          }
          case 'welcome':
            result.iceServersFromServer = msg.iceServers;
            ws.send(JSON.stringify({ type: 'presence-query', hostIds: [opts.hostId] }));
            return;
          case 'presence':
            result.presence = msg.online;
            ws.send(JSON.stringify({ type: 'connect', hostId: opts.hostId }));
            return;
          case 'connecting':
            sessionId = msg.sessionId;
            sendSignal({ type: 'session-request', protocol: 1, clientKey, clientName: 'E2E Chromium', platform: 'web' });
            return;
          case 'relay':
            await onSession(msg.payload);
            return;
          case 'error':
            result.denied = 'server:' + msg.code;
            rejectAuth(new Error(result.denied));
            return;
          case 'ended':
            result.ended = result.ended || 'ended:' + msg.reason;
            return;
        }
        return;
      }
      await onSession(msg);
    }
    ws.onopen = () => {
      if (opts.mode !== 'internet')
        ws.send(JSON.stringify({ type: 'session-request', protocol: 1, clientKey, clientName: 'E2E Chromium', platform: 'web' }));
    };

    return {
      result,
      authDone,
      videoReady,
      send: (msg) => sendControl(msg),
      // Sends a message with an explicit (possibly replayed) sequence number.
      sendRaw: (msg) => dc.send(JSON.stringify(msg)),
      lastSeq: () => seq,
      async inboundVideo() {
        const stats = await pc.getStats();
        let out = null;
        stats.forEach((r) => {
          if (r.type === 'inbound-rtp' && r.kind === 'video') out = { framesDecoded: r.framesDecoded, frameWidth: r.frameWidth, frameHeight: r.frameHeight, codecId: r.codecId, keyFramesDecoded: r.keyFramesDecoded };
        });
        let pair = null;
        stats.forEach((r) => { if (r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded') pair = r; });
        if (pair) {
          const local = stats.get(pair.localCandidateId);
          const remote = stats.get(pair.remoteCandidateId);
          out = { ...out, localType: local && local.candidateType, remoteType: remote && remote.candidateType, rtt: pair.currentRoundTripTime };
        }
        stats.forEach((r) => { if (r.type === 'codec' && out && r.id === out.codecId) out.codec = r.mimeType; });
        return out;
      },
      videoSize() {
        const v = document.getElementById('v');
        return { w: v.videoWidth, h: v.videoHeight };
      },
      close() {
        try { sendSignal({ type: 'bye', reason: 'client done' }); } catch (e) { /* ignore */ }
        if (pc) pc.close();
        ws.close();
      },
    };
  };
})();
