// A network's photo or video whose link stopped working (they expire), shown from the archive's
// copy (/api/media?url=, the gateway's storage) if there is one. One listener for every <img>
// and <video> of the app, so no component has to know: on its first error it asks for the copy;
// if there's none either, it's left as it was.

const COPY = '/api/media?url='
const tried = new WeakSet<Element>()

export const copyUrl = (url: string) => `${COPY}${encodeURIComponent(url)}`

const original = (element: HTMLImageElement | HTMLVideoElement | HTMLSourceElement) => {
  const src = element.getAttribute('src') ?? ''
  return src.startsWith('https://') ? src : null
}

export const startMediaCopies = () => {
  // `error` doesn't bubble: caught on the way down.
  document.addEventListener(
    'error',
    (event) => {
      const element = event.target
      if (!(element instanceof HTMLImageElement || element instanceof HTMLVideoElement || element instanceof HTMLSourceElement)) return
      if (tried.has(element)) return
      const url = original(element)
      if (!url) return
      tried.add(element)
      element.setAttribute('src', copyUrl(url))
      // A <source> only counts once its video loads again.
      if (element instanceof HTMLSourceElement && element.parentElement instanceof HTMLVideoElement) element.parentElement.load()
    },
    true,
  )
}
