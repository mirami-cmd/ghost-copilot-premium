/* ═══════════════════════════════════════════════════════════════
   Ghost Copilot — Frontend Controller (app.js)
   Handles UI state, audio recording, manual input, and
   streaming AI responses from Gemini.
   ═══════════════════════════════════════════════════════════════ */

(function () {
  'use strict';

  /* ─── DOM References ───────────────────────────────────────── */
  const $          = (sel) => document.querySelector(sel);
  const responseEl = $('#response-content');
  const inputEl    = $('#question-input');
  const btnSend    = $('#btn-send');
  const btnMic     = $('#btn-mic');
  const recBadge   = $('#rec-badge');
  const aiBadge    = $('#ai-badge');

  /* ─── State ────────────────────────────────────────────────── */
  let isRecording  = false;
  let isStreaming   = false;
  let streamBuffer = '';
  let audioService = null;

  /* ─── Initialize ───────────────────────────────────────────── */
  async function init() {
    // Load saved config (includes built-in default key)
    const config = await window.ghostAPI.getConfig();

    // Create audio service
    audioService = new AudioCaptureService();

    // Audio chunk → send to Gemini via main process
    audioService.onChunk = (base64, mimeType) => {
      console.log(`[App] Audio chunk: ${Math.round(base64.length / 1024)}KB (${mimeType})`);
      showAIThinking();
      window.ghostAPI.processAudio(base64, mimeType);
    };

    audioService.onError = (msg) => {
      showError(`Audio error: ${msg}`);
      setRecordingState(false);
    };

    // Register event listeners
    setupListeners();
    setupIPCListeners();

    console.log('[App] Ghost Copilot initialized');
  }

  /* ─── Event Listeners ──────────────────────────────────────── */
  function setupListeners() {
    // Send button
    btnSend.addEventListener('click', sendQuestion);

    // Enter key on input
    inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendQuestion();
      }
    });

    // Mic button
    btnMic.addEventListener('click', () => toggleRecording());
  }

  /* ─── IPC Listeners (from main process) ────────────────────── */
  function setupIPCListeners() {
    // Streaming chunks from Gemini
    window.ghostAPI.onStreamChunk((text) => {
      if (!isStreaming) {
        isStreaming = true;
        streamBuffer = '';
        clearResponse();
      }
      streamBuffer += text;
      renderStreamedResponse(streamBuffer);
    });

    // Stream complete
    window.ghostAPI.onStreamDone(() => {
      isStreaming = false;
      hideAIThinking();
      removeCursor();
    });

    // Error
    window.ghostAPI.onError((message) => {
      isStreaming = false;
      hideAIThinking();
      showError(message);
    });

    // Global shortcut: toggle recording
    window.ghostAPI.onToggleRecording(() => toggleRecording());

    // Global shortcut: clear response
    window.ghostAPI.onClearResponse(() => {
      clearResponse();
      showWelcome();
    });
  }

  /* ─── Send Manual Question ─────────────────────────────────── */
  function sendQuestion() {
    const question = inputEl.value.trim();
    if (!question) return;

    inputEl.value = '';
    showAIThinking();
    clearResponse();
    window.ghostAPI.processText(question);
  }

  /* ─── Audio Recording Toggle ───────────────────────────────── */
  async function toggleRecording() {
    try {
      if (isRecording) {
        audioService.stop();
        setRecordingState(false);
      } else {
        await audioService.start();
        setRecordingState(true);
      }
    } catch (err) {
      showError(`Recording failed: ${err.message}`);
      setRecordingState(false);
    }
  }

  function setRecordingState(recording) {
    isRecording = recording;
    btnMic.classList.toggle('recording', recording);
    recBadge.classList.toggle('hidden', !recording);
  }

  /* ─── Response Rendering ───────────────────────────────────── */

  /**
   * Render a streamed Gemini response with basic markdown formatting.
   * Converts **bold**, bullet points, and emoji headers into styled HTML.
   */
  function renderStreamedResponse(text) {
    responseEl.classList.remove('empty-state');

    // Basic markdown → HTML conversion
    let html = escapeHtml(text);

    // Bold: **text** → <strong>text</strong>
    html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

    // Bullet points: • or - at line start
    html = html.replace(/^[•\-\*]\s+/gm, '<span class="bullet">•</span> ');

    // Line breaks
    html = html.replace(/\n/g, '<br>');

    responseEl.innerHTML = `<div class="response-text">${html}<span class="stream-cursor"></span></div>`;

    // Auto-scroll to bottom
    const area = $('#response-area');
    area.scrollTop = area.scrollHeight;
  }

  function removeCursor() {
    const cursor = responseEl.querySelector('.stream-cursor');
    if (cursor) cursor.remove();
  }

  function clearResponse() {
    streamBuffer = '';
    responseEl.innerHTML = '';
    responseEl.classList.remove('empty-state');
  }

  function showWelcome() {
    responseEl.classList.add('empty-state');
    responseEl.innerHTML = `
      <div class="welcome-msg">
        <span class="welcome-icon">👻</span>
        <p>Ready to assist</p>
        <p class="hint">Type a question below or press <kbd>Ctrl+Shift+R</kbd> to record audio</p>
      </div>
    `;
  }

  function showError(message) {
    responseEl.classList.remove('empty-state');
    responseEl.innerHTML = `<div class="error-msg">⚠ ${escapeHtml(message)}</div>`;
  }

  function showSuccess(message) {
    // Briefly show success, then revert
    const original = responseEl.innerHTML;
    responseEl.classList.remove('empty-state');
    responseEl.innerHTML = `<div class="response-text" style="color: var(--accent-green); text-align: center; padding: 16px;">
      ${escapeHtml(message)}
    </div>`;
    setTimeout(() => {
      if (!isStreaming) showWelcome();
    }, 1500);
  }

  /* ─── AI Status Badges ─────────────────────────────────────── */
  function showAIThinking() {
    aiBadge.classList.remove('hidden');
  }

  function hideAIThinking() {
    aiBadge.classList.add('hidden');
  }

  /* ─── Utilities ────────────────────────────────────────────── */
  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  /* ─── Window Drag (via title bar) ──────────────────────────── */
  // Electron's -webkit-app-region: drag handles this natively
  // via the CSS on #drag-handle

  /* ─── Boot ─────────────────────────────────────────────────── */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
