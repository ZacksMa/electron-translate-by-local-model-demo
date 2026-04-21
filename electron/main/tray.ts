import { BrowserWindow, Tray, Menu, nativeImage, app } from 'electron'
import path from 'node:path'

export function createTray(win: BrowserWindow | null): Tray | null {
  const iconPath = path.join(process.env.VITE_PUBLIC || '', 'favicon.ico')
  const icon = nativeImage.createFromPath(iconPath)
  const tray = new Tray(icon.resize({ width: 16, height: 16 }))

  const contextMenu = Menu.buildFromTemplate([
    { label: '显示窗口', click: () => win?.show() },
    { label: '隐藏窗口', click: () => win?.hide() },
    { type: 'separator' },
    { label: '退出', click: () => app.quit() }
  ])

  tray.setToolTip('翻译助手')
  tray.setContextMenu(contextMenu)
  tray.on('click', () => win?.show())

  return tray
}