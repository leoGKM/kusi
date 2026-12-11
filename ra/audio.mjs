const UNLOCK_AUDIO = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';

export function createAudioController(cards, rootUrl, { button, onError, audio = new Audio() }) {
  const routes = new Map(cards.map((card) => [card.target, card.audio]));
  const visible = new Set();
  let enabled = false;
  let ready = false;
  let current = null;
  let version = 0;
  audio.preload = 'none';
  audio.loop = false;

  function stop() {
    version++;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    audio.muted = false;
    current = null;
  }

  async function play(name) {
    if (!ready || !enabled || !visible.has(name) || !routes.has(name)) return;
    if (current === name && !audio.paused) return;
    stop();
    current = name;
    const token = version;
    audio.src = new URL(routes.get(name), rootUrl).href;
    try { await audio.play(); } catch (error) {
      if (token === version && enabled) onError(error);
    }
  }

  async function toggle() {
    if (!ready) return;
    enabled = !enabled;
    button.setAttribute('aria-pressed', String(enabled));
    button.textContent = enabled ? 'Silenciar audio' : 'Activar audio';
    if (!enabled) { stop(); return; }
    const name = [...visible][0];
    if (name) { await play(name); return; }
    // Use the same single media element to unlock audio from a user gesture.
    stop();
    const token = version;
    audio.muted = true;
    audio.src = UNLOCK_AUDIO;
    try { await audio.play(); } catch { /* A later gesture can retry playback. */ }
    if (token === version) stop();
  }

  button.addEventListener('click', toggle);
  return {
    found(name) { if (routes.has(name)) { visible.add(name); void play(name); } },
    lost(name) { visible.delete(name); if (current === name) stop(); },
    setReady(value) {
      ready = value;
      button.disabled = !value;
      if (!value) stop();
      else if (visible.size) void play([...visible][0]);
    },
    stop,
    dispose() { stop(); visible.clear(); button.removeEventListener('click', toggle); },
  };
}
