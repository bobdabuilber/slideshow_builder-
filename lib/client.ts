export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init)
  const data = (await response.json().catch(() => ({}))) as { error?: string }
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`)
  return data as T
}

export function mediaUrl(projectId: string, relativePath: string | null, version: string) {
  if (!relativePath) return ""
  return `/api/media/${projectId}/${relativePath}?v=${encodeURIComponent(version)}`
}
