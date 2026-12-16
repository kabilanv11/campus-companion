// The Android app's own updates. On open and on return to the front it asks GitHub for the latest
// release of campus-companion; if its build number is higher, it downloads the APK and Android
// shows its Install screen. Data changes never need this: they arrive through the data repo.
import { Capacitor, registerPlugin } from '@capacitor/core'
import { token } from '@/sync/config'

export const CODE_REPO = 'kabilanv11/campus-companion'
const ASSET = 'campus.apk'

interface ApkUpdater {
  info(): Promise<{ versionCode: number; versionName: string; canInstall: boolean }>
  allowInstalls(): Promise<void>
  install(o: { url: string; token: string | null }): Promise<void>
}

const plugin = registerPlugin<ApkUpdater>('ApkUpdater')

export const isNative = () => Capacitor.isNativePlatform()

export interface AvailableUpdate {
  versionCode: number
  assetUrl: string
}

/** Release tags are `v<build number>`; the build number is the APK's versionCode. */
export function buildNumber(tag: string): number | null {
  const m = /^v(\d+)$/.exec(tag)
  return m ? Number(m[1]) : null
}

export async function checkForUpdate(): Promise<AvailableUpdate | null> {
  const tok = token.get()
  if (!isNative() || !tok) return null
  const [{ versionCode }, res] = await Promise.all([
    plugin.info(),
    fetch(`https://api.github.com/repos/${CODE_REPO}/releases/latest`, {
      cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${tok}` },
    }),
  ])
  if (!res.ok) return null
  const rel = (await res.json()) as { tag_name: string; assets: { name: string; url: string }[] }
  const latest = buildNumber(rel.tag_name)
  const asset = rel.assets.find((a) => a.name === ASSET)
  if (!latest || !asset || latest <= versionCode) return null
  return { versionCode: latest, assetUrl: asset.url }
}

/** Downloads and opens Android's installer. The first time, Android asks to allow installs from this app. */
export async function installUpdate(u: AvailableUpdate): Promise<'installing' | 'needs-permission'> {
  const { canInstall } = await plugin.info()
  if (!canInstall) {
    await plugin.allowInstalls()
    return 'needs-permission'
  }
  await plugin.install({ url: u.assetUrl, token: token.get() })
  return 'installing'
}

export const appVersion = async () => (isNative() ? (await plugin.info()).versionName : null)
