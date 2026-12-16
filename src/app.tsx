import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { toast } from 'sonner'
import { db, getSettings, updateSettings } from '@/db/schema'
import { loadDemoData } from '@/lib/demo'
import { useRouter, type Pushed } from '@/lib/router'
import { applyTheme, watchSystemTheme, type ThemeSetting } from '@/lib/theme'
import { useAppUpdate, usePersistentStorage } from '@/sw-update'
import { Toaster } from '@/components/ui/sonner'
import { TabBar } from '@/ui/TabBar'
import { Fab } from '@/ui/Fab'
import { HeaderIcons } from '@/ui/HeaderIcons'
import { ToastPill } from '@/ui/Toast'
import { CaptureSheet, type CaptureRequest } from '@/ui/CaptureSheet'
import { Today } from '@/screens/Today'
import { Attendance } from '@/screens/Attendance'
import { Schedule } from '@/screens/Schedule'
import { Calendar } from '@/screens/Calendar'
import { Settings } from '@/screens/Settings'
import { syncNow } from '@/sync/engine'
import { checkForUpdate, installUpdate, isNative, type AvailableUpdate } from '@/native/updater'
import { App as CapApp } from '@capacitor/app'
import { refreshWidget } from '@/native/widget'

const SYNC_EVERY_MS = 30 * 60 * 1000
/** While the app is open, look for new data this often: one small GitHub call when nothing changed. */
const PULL_EVERY_MS = 60 * 1000

/** Android app: offers a newer APK from GitHub on open and on return, and handles the back button. */
function useNativeShell() {
  useEffect(() => {
    if (!isNative()) return
    const offer = (u: AvailableUpdate) =>
      toast.custom(
        () => (
          <ToastPill
            message="New version ready"
            action="Install"
            onAction={() =>
              void installUpdate(u).then(
                (r) => r === 'needs-permission' && toast.custom(() => <ToastPill message="Allow installs, then tap Install again" />, { id: 'apk-perm', duration: 6000 }),
                () => toast.custom(() => <ToastPill message="Download failed. Try again later." />, { id: 'apk-fail', duration: 5000 }),
              )
            }
          />
        ),
        { id: 'apk-update', duration: Infinity },
      )
    const check = () => void checkForUpdate().then((u) => u && offer(u), () => {})
    check()
    const onVisible = () => document.visibilityState === 'visible' && check()
    document.addEventListener('visibilitychange', onVisible)
    const back = CapApp.addListener('backButton', ({ canGoBack }) => (canGoBack ? window.history.back() : void CapApp.exitApp()))
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      void back.then((h) => h.remove())
    }
  }, [])
}

/** Syncs with the data repo on open, on return to the app, and every minute while it is open. */
function useDataSync() {
  useEffect(() => {
    void syncNow()
    const onVisible = () => document.visibilityState === 'visible' && void syncNow()
    document.addEventListener('visibilitychange', onVisible)
    const id = setInterval(() => document.visibilityState === 'visible' && void syncNow(), PULL_EVERY_MS)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      clearInterval(id)
    }
  }, [])
}

/** Android app: hands the home-screen widget a fresh snapshot and takes its taps, on open and after each change. */
function useWidget() {
  const records = useLiveQuery(() => Promise.all([db.sessions.toArray(), db.courseOverrides.toArray(), db.settings.get('app'), db.tasks.toArray()]))
  useEffect(() => {
    if (!isNative()) return
    const onVisible = () => document.visibilityState === 'visible' && void refreshWidget()
    document.addEventListener('visibilitychange', onVisible)
    const id = setInterval(() => void refreshWidget(), SYNC_EVERY_MS)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      clearInterval(id)
    }
  }, [])
  useEffect(() => {
    if (!isNative() || !records) return
    const t = setTimeout(() => void refreshWidget(), 400)
    return () => clearTimeout(t)
  }, [records])
}

export function App() {
  const { route, go, back } = useRouter()
  const [captureOpen, setCaptureOpen] = useState(false)
  const [captureRequest, setCaptureRequest] = useState<CaptureRequest>({})
  const capture = (request: CaptureRequest = {}) => {
    setCaptureRequest(request)
    setCaptureOpen(true)
  }
  const settings = useLiveQuery(() => db.settings.get('app'))
  const theme: ThemeSetting = settings?.theme ?? 'system'

  useEffect(() => {
    getSettings().then(loadDemoData)
  }, [])

  // Theme: apply on change and follow the phone while on System.
  const themeRef = useRef(theme)
  themeRef.current = theme
  useEffect(() => applyTheme(theme), [theme])
  useEffect(() => watchSystemTheme(() => themeRef.current), [])

  usePersistentStorage()
  useDataSync()
  useNativeShell()
  useWidget()

  const { needRefresh, reload } = useAppUpdate()
  useEffect(() => {
    if (!needRefresh) return
    toast.custom(() => <ToastPill message="Update available" action="Reload" onAction={reload} />, {
      id: 'update',
      duration: Infinity,
    })
  }, [needRefresh, reload])

  const open = (screen: Pushed) => go({ tab: route.tab, screen })
  const showFab = !route.screen

  return (
    <>
      {route.screen === 'calendar' ? (
        <Calendar onBack={back} />
      ) : route.screen === 'settings' ? (
        <Settings theme={theme} onTheme={(t) => updateSettings({ theme: t })} onBack={back} />
      ) : route.tab === 'schedule' ? (
        <Schedule />
      ) : route.tab === 'attendance' ? (
        <Attendance onAdd={(text) => capture({ text })} />
      ) : (
        <Today onSchedule={() => go({ tab: 'schedule' })} onBackup={() => open('settings')} />
      )}

      {!route.screen && <HeaderIcons onOpen={open} />}

      {showFab && <Fab onClick={() => capture()} />}
      <TabBar active={route.tab} onSelect={(tab) => go({ tab })} />
      <CaptureSheet open={captureOpen} request={captureRequest} onOpenChange={setCaptureOpen} />
      <Toaster />
    </>
  )
}
