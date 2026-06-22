/* ═══════════════════════════════════════════════════════════════
   Ghost Copilot — Preload Script (Secure IPC Bridge)
   Exposes a safe `ghostAPI` to the renderer via contextBridge.
   ═══════════════════════════════════════════════════════════════ */

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ghostAPI', {

  /* ── Configuration ─────────────────────────────────────────── */
  getConfig:  ()       => ipcRenderer.invoke('get-config'),
  saveConfig: (config) => ipcRenderer.invoke('save-config', config),

  /* ── AI Processing ─────────────────────────────────────────── */

  /**
   * Send audio chunk to Gemini for multimodal analysis.
   * @param {string} audioBase64 - Base64-encoded audio data
   * @param {string} mimeType    - MIME type (e.g. 'audio/webm')
   */
  processAudio: (audioBase64, mimeType) => {
    ipcRenderer.send('process-audio', audioBase64, mimeType);
  },

  /**
   * Send a manual text question to Gemini.
   * @param {string} question - The question text
   */
  processText: (question) => {
    ipcRenderer.send('process-text', question);
  },

  /* ── Streaming Response Listeners ──────────────────────────── */

  /** Called for each streamed text chunk from Gemini */
  onStreamChunk: (callback) => {
    ipcRenderer.on('ai-stream-chunk', (_event, text) => callback(text));
  },

  /** Called when Gemini stream completes */
  onStreamDone: (callback) => {
    ipcRenderer.on('ai-stream-done', () => callback());
  },

  /** Called on Gemini or config errors */
  onError: (callback) => {
    ipcRenderer.on('ai-error', (_event, message) => callback(message));
  },

  /* ── Main Process Event Listeners ──────────────────────────── */

  /** Global shortcut: toggle audio recording */
  onToggleRecording: (callback) => {
    ipcRenderer.on('toggle-recording', () => callback());
  },

  /** Global shortcut: clear current response */
  onClearResponse: (callback) => {
    ipcRenderer.on('clear-response', () => callback());
  },

  /** Visibility changed (show/hide) */
  onVisibilityChanged: (callback) => {
    ipcRenderer.on('visibility-changed', (_event, visible) => callback(visible));
  },

  /* ── Window Drag ───────────────────────────────────────────── */

  /** Move the overlay window by delta pixels */
  dragWindow: (dx, dy) => {
    ipcRenderer.send('window-drag', { dx, dy });
  },
});
