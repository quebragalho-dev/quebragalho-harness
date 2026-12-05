/** Expose only localized copy and QG sign-in controls to Welcome. */
import { contextBridge, ipcRenderer } from 'electron'
import { resolveDesktopLocale } from './locale.ts'
import { WELCOME_IPC, type WelcomeApi, type WelcomeState } from './welcome-api.ts'

const prefix = '--dsh-welcome-locale='
const locale = process.argv.find(argument => argument.startsWith(prefix))?.slice(prefix.length)
if (locale === undefined) throw new Error('desktop welcome: missing window locale')
const api: WelcomeApi = {
  ...resolveDesktopLocale(locale),
  startSignIn: () => ipcRenderer.invoke(WELCOME_IPC.start) as Promise<void>,
  cancelSignIn: () => ipcRenderer.invoke(WELCOME_IPC.cancel) as Promise<void>,
  openBrowser: () => ipcRenderer.invoke(WELCOME_IPC.openBrowser) as Promise<boolean>,
  openCreateAccount: () => ipcRenderer.invoke(WELCOME_IPC.createAccount) as Promise<boolean>,
  onAccountState: (listener) => {
    const receive = (_event: Electron.IpcRendererEvent, state: WelcomeState): void => { listener(state) }
    ipcRenderer.on(WELCOME_IPC.state, receive)
    return () => { ipcRenderer.removeListener(WELCOME_IPC.state, receive) }
  },
}
contextBridge.exposeInMainWorld('dshWelcome', api)
