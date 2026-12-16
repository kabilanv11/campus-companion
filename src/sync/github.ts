// The few GitHub REST calls the sync needs. Runs in the browser and in the Android web view.
const API = 'https://api.github.com'

export class GitHubError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export interface TreeEntry {
  path: string
  sha: string
}

async function call(token: string, path: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(API + path, {
    ...init,
    cache: 'no-store',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
  })
  if (!res.ok) {
    let msg = res.statusText
    try {
      msg = ((await res.json()) as { message?: string }).message ?? msg
    } catch {
      // keep the status text
    }
    throw new GitHubError(res.status, msg)
  }
  return res
}

export function decodeBase64(b64: string): string {
  const bin = atob(b64.replace(/\s/g, ''))
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))
}

export function encodeBase64(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

/** Every file on the branch with its blob sha, in one call. */
export async function getTree(token: string, repo: string, branch: string): Promise<TreeEntry[]> {
  const res = await call(token, `/repos/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`)
  const body = (await res.json()) as { tree: { path: string; sha: string; type: string }[] }
  return body.tree.filter((t) => t.type === 'blob').map(({ path, sha }) => ({ path, sha }))
}

export async function getBlobText(token: string, repo: string, sha: string): Promise<string> {
  const res = await call(token, `/repos/${repo}/git/blobs/${sha}`)
  return decodeBase64(((await res.json()) as { content: string }).content)
}

/** Creates or replaces a file. `sha` is the blob being replaced; GitHub refuses (409) if it moved on. Returns the new blob sha. */
export async function putFile(token: string, repo: string, branch: string, path: string, text: string, sha: string | undefined, message: string): Promise<string> {
  const res = await call(token, `/repos/${repo}/contents/${path}`, {
    method: 'PUT',
    body: JSON.stringify({ message, content: encodeBase64(text), branch, ...(sha ? { sha } : {}) }),
  })
  return ((await res.json()) as { content: { sha: string } }).content.sha
}
