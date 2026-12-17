/** Item 26: what to do so the reviewer (AI or trainer) can open the link. Shown under the link field as the student types. */
export function linkHint(raw: string): string | null {
  let host = ''
  try { host = new URL(raw.trim()).hostname.toLowerCase() } catch { return null }
  if (/(^|\.)n8n\.(cloud|io)$/.test(host))
    return 'n8n workflows need your sign-in to open. In n8n open the workflow, click ⋯ → Download, put the JSON file in a public GitHub repository and paste that link (or a public link that opens without signing in).'
  if (/^(docs|drive|sheets|slides)\.google\.com$/.test(host))
    return 'In Google Docs, Sheets or Drive click Share → General access → "Anyone with the link" (Viewer) before you submit, or the reviewer cannot open it.'
  if (host === 'github.com' || host === 'www.github.com')
    return 'Make sure the repository is public (Settings → General → Danger Zone → Change visibility).'
  if (/(^|\.)(canva\.com|figma\.com)$/.test(host))
    return 'Use a view-only share link that opens without signing in (Share → "Anyone with the link").'
  return null
}
