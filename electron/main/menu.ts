import { BrowserWindow, Menu, globalShortcut } from 'electron'

export function createMenu(win: BrowserWindow | null) {
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: '文件',
      submenu: [
        { label: '新建对话', accelerator: 'CmdOrCtrl+N', click: () => win?.webContents.send('new-chat') },
        { type: 'separator' },
        { label: '退出', accelerator: 'CmdOrCtrl+Q', click: () => require('electron').app.quit() }
      ]
    },
    {
      label: '编辑',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      ]
    },
    {
      label: '视图',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: '帮助',
      submenu: [
        { label: '关于', click: () => win?.webContents.send('show-about') }
      ]
    }
  ]

  const menu = Menu.buildFromTemplate(template)
  Menu.setApplicationMenu(menu)
}

export function registerGlobalShortcuts(win: BrowserWindow | null) {
  globalShortcut.register('CommandOrControl+Tab', () => {
    win?.webContents.send('toggle-voice-input')
  })

  globalShortcut.register('CommandOrControl+Shift+T', () => {
    win?.webContents.send('toggle-translation')
  })
}

export function unregisterAllGlobalShortcuts() {
  globalShortcut.unregisterAll()
}