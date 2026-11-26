// Audio playback (one shared element, required for iOS autoplay rules) and recording.
import { audioUrl } from './content.js';
import { getState } from './store.js';

const player = new Audio();
player.preload = 'auto';
player.setAttribute('playsinline', '');
let playToken = 0;

function setRate(rate) {
  player.preservesPitch = true;
  player.webkitPreservesPitch = true;
  player.defaultPlaybackRate = rate;
  player.playbackRate = rate;
}

export const hasAudio = (id) => !!audioUrl(id);

// Play a content item's audio. Resolves when playback ends (or fails).
export function playItem(id, { slow = false } = {}) {
  const url = audioUrl(id);
  if (!url) return Promise.resolve(false);
  return playUrl(url, slow ? getState().settings.slowRate || 0.7 : 1);
}

export function playUrl(url, rate = 1) {
  const token = ++playToken;
  player.pause();
  player.src = url;
  setRate(rate);
  return new Promise((resolve) => {
    const done = (ok) => { cleanup(); resolve(ok); };
    const onEnd = () => done(true);
    const onErr = () => done(false);
    const cleanup = () => { player.removeEventListener('ended', onEnd); player.removeEventListener('error', onErr); };
    player.addEventListener('ended', onEnd);
    player.addEventListener('error', onErr);
    const p = player.play();
    if (p && p.catch) p.catch(() => { if (token === playToken) done(false); });
    // Safety timeout
    setTimeout(() => { if (token === playToken) done(true); }, 15000);
    player.onloadedmetadata = () => setRate(rate);
  });
}

export function stopAudio() {
  playToken++;
  player.pause();
}

// ---------- Recording ----------
let stream = null;
let recorder = null;
let chunks = [];
let autoStop = null;

export const canRecord = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);

function pickMime() {
  const types = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/aac'];
  return types.find((t) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || '';
}

export async function ensureMic() {
  if (stream && stream.getTracks().some((t) => t.readyState === 'live')) return stream;
  stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  return stream;
}

export async function startRecording(maxMs = 12000, onAutoStop) {
  await ensureMic();
  stopAudio();
  const mime = pickMime();
  recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  chunks = [];
  recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  recorder.start();
  clearTimeout(autoStop);
  autoStop = setTimeout(() => { if (recorder && recorder.state === 'recording') onAutoStop && onAutoStop(); }, maxMs);
}

export function stopRecording() {
  clearTimeout(autoStop);
  return new Promise((resolve) => {
    if (!recorder || recorder.state !== 'recording') return resolve(null);
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/mp4' });
      resolve(blob.size ? URL.createObjectURL(blob) : null);
    };
    recorder.stop();
  });
}

// Release the microphone (removes the iOS recording indicator)
export function releaseMic() {
  clearTimeout(autoStop);
  if (recorder && recorder.state === 'recording') recorder.stop();
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null;
  recorder = null;
}
