// Downloading a photo or video of a post. Browsers only download files of this same site
// directly; the networks' files go through the gateway (/api/download), which only fetches
// from the networks' media servers.

const extension = (url: string, video: boolean) => {
  const found = url.split('?')[0].match(/\.(jpe?g|png|gif|webp|mp4|mov|webm)$/i)?.[1]
  return found ? found.toLowerCase().replace('jpeg', 'jpg') : video ? 'mp4' : 'jpg'
}

// A file name for it: "<name>-<n>.<ext>".
export const downloadName = (url: string, name: string, index: number, video: boolean) =>
  `${name.replace(/[^\w.-]+/g, '-').slice(0, 60) || 'social-apis'}-${index + 1}.${extension(url, video)}`

export const downloadHref = (url: string, name: string) =>
  url.startsWith('/') ? url : `/api/download?url=${encodeURIComponent(url)}&name=${encodeURIComponent(name)}`
