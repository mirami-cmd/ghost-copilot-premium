/* ═══════════════════════════════════════════════════════════════
   Ghost Copilot — Electron Main Process
   Invisible overlay + Neural AI + system audio capture
   ═══════════════════════════════════════════════════════════════ */

const {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  desktopCapturer,
  screen,
  Tray,
  Menu,
  nativeImage,
} = require('electron');
const path = require('path');
const fs   = require('fs');

/* ─── State ──────────────────────────────────────────────────── */

let mainWindow = null;
let tray       = null;
let isVisible  = true;
let genAI      = null;

/* ─── Configuration ──────────────────────────────────────────── */

const DEFAULT_API_KEY = ''; // ⚠ Set your Gemini API key in Settings (⚙ icon)
const DEFAULT_MODEL   = 'gemini-2.5-flash';
const CONFIG_PATH = path.join(app.getPath('userData'), 'ghost-config.json');

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const saved = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
      // Ensure there is always a working key (user-saved takes priority)
      return {
        apiKey: saved.apiKey || DEFAULT_API_KEY,
        model:  saved.model  || DEFAULT_MODEL,
      };
    }
  } catch (err) {
    console.error('[Config] Load error:', err.message);
  }
  // First run — use built-in defaults
  return { apiKey: DEFAULT_API_KEY, model: DEFAULT_MODEL };
}

function saveConfig(config) {
  try {
    fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2));
  } catch (err) {
    console.error('[Config] Save error:', err.message);
  }
}

/* ─── Neural AI Engine ─────────────────────────────────────── */

const SYSTEM_PROMPT = [
  'You are a real-time interview and meeting copilot.',
  'You analyze audio or text questions and provide instant, high-value, concise answers.',
  '',
  'CRITICAL RULES:',
  '- Be extremely brief. Bullet points ONLY.',
  '- No conversational filler. Go straight to the answer.',
  '- Maximum 100 words per response.',
  '- Never refuse to answer. Always provide helpful talking points.',
  '- If given audio, first identify the question being asked, then answer.',
  '- If no clear question is detected, summarize the key discussion points.',
  '',
  'OUTPUT FORMAT (use this EXACT layout every time):',
  '🎯 **[Core Answer]** → One short sentence with the direct answer.',
  '🔑 **Key Points:**',
  '• **[Point 1]** → Brief explanation (3-7 words).',
  '• **[Point 2]** → Brief explanation (3-7 words).',
  '• **[Point 3]** → Brief explanation (optional, 3-7 words).',
  '🚀 **Pro-Tip:** One powerful buzzword, metric, or framework name.',
].join('\n');

function initGemini(apiKey) {
  if (!apiKey) { genAI = null; return; }
  try {
    const { GoogleGenAI } = require('@google/genai');
    genAI = new GoogleGenAI({ apiKey });
    console.log('[AI] Initialized successfully');
  } catch (err) {
    console.error('[AI] Init error:', err.message);
    genAI = null;
  }
}

/**
 * Stream an AI response back to the renderer.
 * @param {Electron.IpcMainEvent} event - IPC event for reply
 * @param {string|Array} contents       - Text string or multimodal parts array
 * @param {object} config               - User config (model, etc.)
 */
async function streamGeminiResponse(event, contents, config) {
  if (!genAI) {
    event.reply('ai-error', 'No API key configured. Click the ⚙ icon to add your AI key.');
    return;
  }

  try {
    const response = await genAI.models.generateContentStream({
      model: config.model || 'gemini-2.5-flash',
      contents,
      config: {
        systemInstruction: SYSTEM_PROMPT,
        maxOutputTokens: 400,
        temperature: 0.7,
      },
    });

    for await (const chunk of response) {
      if (chunk.text) {
        event.reply('ai-stream-chunk', chunk.text);
      }
    }
    event.reply('ai-stream-done');
  } catch (error) {
    console.error('[AI] Stream error:', error.message);
    event.reply('ai-error', `AI error: ${error.message}`);
  }
}

/* ─── Window Creation ────────────────────────────────────────── */

function createWindow() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width, height } = primaryDisplay.workAreaSize;

  mainWindow = new BrowserWindow({
    width:  440,
    height: 420,
    x: width  - 460,
    y: height - 440,
    transparent:  true,
    frame:        false,
    alwaysOnTop:  true,
    skipTaskbar:  true,
    hasShadow:    false,
    resizable:    true,
    minimizable:  false,
    maximizable:  false,
    fullscreenable: false,
    webPreferences: {
      preload:          path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration:  false,
      sandbox:          false,   // Needed for desktopCapturer in preload
    },
  });

  /* ── Ghost Mode: invisible to screen capture ── */
  mainWindow.setContentProtection(true);
  mainWindow.setAlwaysOnTop(true, 'screen-saver');

  /* ── Auto-grant system audio loopback ── */
  mainWindow.webContents.session.setDisplayMediaRequestHandler(
    (request, callback) => {
      desktopCapturer.getSources({ types: ['screen'] }).then((sources) => {
        if (sources.length > 0) {
          callback({ video: sources[0], audio: 'loopback' });
        } else {
          callback(null);
        }
      });
    },
  );

  mainWindow.loadFile(path.join(__dirname, 'src', 'renderer', 'index.html'));

  /* Hide default menu bar */
  mainWindow.setMenuBarVisibility(false);

  mainWindow.on('closed', () => { mainWindow = null; });
}

/* ─── System Tray ────────────────────────────────────────────── */

function createTray() {
  const iconPath = path.join(__dirname, 'assets', 'icon.png');
  let icon;

  if (fs.existsSync(iconPath)) {
    icon = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });
  } else {
    /* Fallback: create a 16×16 cyan square icon */
    icon = nativeImage.createEmpty();
  }

  try {
    tray = new Tray(icon);
    tray.setToolTip('Ghost Copilot');
    const contextMenu = Menu.buildFromTemplate([
      { label: 'Show / Hide  (Ctrl+Shift+G)', click: () => toggleVisibility() },
      { type: 'separator' },
      { label: 'Quit  (Ctrl+Shift+Q)', click: () => app.quit() },
    ]);
    tray.setContextMenu(contextMenu);
  } catch (err) {
    console.warn('[Tray] Could not create tray icon:', err.message);
  }
}

/* ─── Visibility Toggle ──────────────────────────────────────── */

function toggleVisibility() {
  if (!mainWindow) return;
  if (isVisible) {
    mainWindow.hide();
  } else {
    mainWindow.show();
    mainWindow.setAlwaysOnTop(true, 'screen-saver');
  }
  isVisible = !isVisible;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('visibility-changed', isVisible);
  }
}

/* ─── Global Shortcuts ───────────────────────────────────────── */

function registerShortcuts() {
  globalShortcut.register('CommandOrControl+Shift+G', toggleVisibility);

  globalShortcut.register('CommandOrControl+Shift+R', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('toggle-recording');
    }
  });

  globalShortcut.register('CommandOrControl+Shift+X', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('clear-response');
    }
  });

  globalShortcut.register('CommandOrControl+Shift+Q', () => {
    app.quit();
  });
}

/* ─── IPC Handlers ───────────────────────────────────────────── */

/* Config management */
ipcMain.handle('get-config', async () => loadConfig());

ipcMain.handle('save-config', async (_event, config) => {
  saveConfig(config);
  initGemini(config.apiKey);
  return { success: true };
});

/* Process audio through AI (multimodal — single API call) */
ipcMain.on('process-audio', async (event, audioBase64, mimeType) => {
  const config = loadConfig();
  if (!genAI) initGemini(config.apiKey);

  const contents = [
    {
      role: 'user',
      parts: [
        {
          inlineData: {
            mimeType: mimeType || 'audio/webm',
            data: audioBase64,
          },
        },
        {
          text: 'Listen to this audio carefully. Identify any questions or topics being discussed. Provide a concise, structured answer for each question detected using the required format.',
        },
      ],
    },
  ];

  await streamGeminiResponse(event, contents, config);
});

/* Process manual text question through Gemini */
ipcMain.on('process-text', async (event, question) => {
  const config = loadConfig();
  if (!genAI) initGemini(config.apiKey);

  await streamGeminiResponse(event, question, config);
});

/* Window drag support */
ipcMain.on('window-drag', (_event, { dx, dy }) => {
  if (!mainWindow) return;
  const [x, y] = mainWindow.getPosition();
  mainWindow.setPosition(x + dx, y + dy);
});

/* ─── App Lifecycle ──────────────────────────────────────────── */

app.whenReady().then(() => {
  const config = loadConfig();
  initGemini(config.apiKey);

  createWindow();
  createTray();
  registerShortcuts();

  console.log('[Ghost Copilot] Running — Ctrl+Shift+G to toggle visibility');
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
