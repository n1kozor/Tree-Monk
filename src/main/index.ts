import { app, shell, BrowserWindow, dialog, nativeTheme } from 'electron'
import { join } from 'path'
import { existsSync } from 'fs'
import { getDb, closeDb } from './db/connection'
import { registerIpc } from './ipc'
import { setApiChangeBroadcaster, startApiIfEnabled, stopApiServer } from './api/server'
import { Channels } from '@shared/ipc'
import { destroyExportWindow } from './treeExport'
import { registerMediaScheme, registerMediaProtocol } from './mediaProtocol'
import { registerPluginScheme, registerPluginProtocol } from './pluginProtocol'
import { emptyVoiceTrash } from './voice'

// AppImage on newer Linux (e.g. Ubuntu 24.04) restricts unprivileged user
// namespaces and ships chrome-sandbox without the SUID-root bit, so Chromium's
// setuid sandbox aborts on launch ("The SUID sandbox helper binary was found,
// but is not configured correctly"). The renderer already runs with
// `sandbox: false`, so disabling the setuid sandbox launcher here is consistent
// and lets the AppImage start without the user passing --no-sandbox manually.
if (process.platform === 'linux' && process.env.APPIMAGE) {
  app.commandLine.appendSwitch('no-sandbox')
}

// Privileged custom schemes (tmedia://, tmplugin://) must be registered
// before app `ready`.
registerMediaScheme()
registerPluginScheme()

const isDev = !app.isPackaged
// Bundled app icon (extraResources → resources/icon.png) for the window + taskbar.
const ICON = join(process.resourcesPath, 'icon.png')

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    ...(existsSync(ICON) ? { icon: ICON } : {}),
    // Seen beside the page while the window is being resized.
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#09090b' : '#f7f4f0',
    autoHideMenuBar: true,
    titleBarStyle: 'default',
    webPreferences: {
      preload: join(__dirname, '../preload/index.mjs'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  win.on('ready-to-show', () => win.show())

  // The hidden export window must not keep the app alive once the main window
  // closes — drop it so `window-all-closed` fires normally.
  win.on('closed', () => destroyExportWindow())

  win.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  const rendererUrl = process.env['ELECTRON_RENDERER_URL']
  if (isDev && rendererUrl) {
    win.loadURL(rendererUrl)
    win.webContents.openDevTools({ mode: 'detach' })
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// Single-instance lock: a second launch (an accidental double-click, or relaunch
// from the taskbar) would otherwise open the SAME database file in a second
// process and contend on the SQLite/WAL lock — which can hang the new instance
// forever on the splash. Instead, hand off to the already-running window.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0]
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })

  app.whenReady().then(() => {
    // Open/create the database before any IPC can hit it. If this throws (locked
    // file, AV quarantine, corrupt DB, no write access…) we still bring up the
    // window + IPC so the renderer gets a clear error instead of an eternal
    // splash, and we tell the user what happened.
    try {
      getDb()
    } catch (err) {
      dialog.showErrorBox(
        'TreeMonk',
        'Nem sikerült megnyitni az adatbázist.\nCould not open the database.\n\n' +
          String((err as Error)?.message ?? err)
      )
    }
    // Recordings of people deleted in an earlier run: no undo can reach them now.
    try {
      emptyVoiceTrash()
    } catch {
      /* data folder unavailable — try again next start */
    }
    registerMediaProtocol()
    registerPluginProtocol()
    registerIpc()
    // Local API server (Settings-toggled): external writes refresh open windows.
    setApiChangeBroadcaster(() => {
      for (const w of BrowserWindow.getAllWindows()) w.webContents.send(Channels.apiServer.onExternalChange)
    })
    startApiIfEnabled()
    createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('will-quit', () => stopApiServer())

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('will-quit', () => closeDb())
}
