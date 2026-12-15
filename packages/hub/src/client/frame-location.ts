/**
 * Live location tracking for a same-origin iframe dock. Combines `popstate` /
 * `hashchange`, wrapped `history.pushState`/`replaceState`, Navigation API
 * `currententrychange` (catches pre-captured `pushState` refs), and `load`
 * (re-subscribes after document navigation). Duplicate hrefs are deduped;
 * cross-origin frames are unreadable and emit nothing.
 */

/** The minimal `history` surface the watcher wraps. Injectable for tests. */
export interface FrameLocationHistory {
  pushState: (...args: any[]) => void
  replaceState: (...args: any[]) => void
}

/** The minimal frame-window surface the watcher reads and subscribes to. */
export interface FrameLocationWindow {
  readonly location: { readonly href: string }
  readonly history?: FrameLocationHistory
  /** Present only where the Navigation API ships. */
  readonly navigation?: {
    addEventListener: (type: 'currententrychange', listener: () => void) => void
    removeEventListener: (type: 'currententrychange', listener: () => void) => void
  }
  addEventListener: (type: 'popstate' | 'hashchange', listener: () => void) => void
  removeEventListener: (type: 'popstate' | 'hashchange', listener: () => void) => void
}

/** The minimal iframe surface the watcher needs. Injectable for tests. */
export interface FrameLocationTarget {
  readonly contentWindow: FrameLocationWindow | null
  addEventListener: (type: 'load', listener: () => void) => void
  removeEventListener: (type: 'load', listener: () => void) => void
}

export interface WatchFrameLocationOptions {
  /** The live iframe whose location is tracked. */
  iframe: FrameLocationTarget
  /** Called with the frame's `location.href` on each observed change. */
  onChange: (href: string) => void
  /**
   * The href the caller already shows, so an initial report is only made when
   * the frame is somewhere else (a frame re-attached mid-session, say).
   */
  initial?: string
}

/**
 * Track a frame's location until the returned disposer is called. Disposing
 * detaches every listener and restores any wrapped `history` method, leaving the
 * embedded page as it was found.
 */
export function watchFrameLocation(options: WatchFrameLocationOptions): () => void {
  const { iframe, onChange } = options
  let lastReported = options.initial
  let detach: (() => void) | undefined
  let disposed = false

  /**
   * The frame's window, or `null` when its location can't be read. Touching
   * `location.href` is the cross-origin probe, since it throws for a foreign
   * document, where there is nothing to observe.
   */
  function readableWindow(): FrameLocationWindow | null {
    try {
      const win = iframe.contentWindow
      return win && typeof win.location.href === 'string'
        ? win
        : null
    }
    catch {
      return null
    }
  }

  function report(): void {
    const href = readableWindow()?.location.href
    // `about:blank` is the placeholder document a fresh iframe holds until its
    // `src` commits; reporting it would overwrite the real route with a blank.
    if (!href || href === 'about:blank' || href === lastReported)
      return
    lastReported = href
    onChange(href)
  }

  function subscribe(): void {
    const win = readableWindow()
    if (!win)
      return
    const listeners: (() => void)[] = []

    win.addEventListener('popstate', report)
    win.addEventListener('hashchange', report)
    listeners.push(() => {
      win.removeEventListener('popstate', report)
      win.removeEventListener('hashchange', report)
    })

    const { navigation, history } = win
    if (navigation) {
      navigation.addEventListener('currententrychange', report)
      listeners.push(() => navigation.removeEventListener('currententrychange', report))
    }
    if (history) {
      // Wrap rather than replace: the original still does the navigating, and
      // goes back onto the object untouched when this watcher is disposed.
      const originals = { pushState: history.pushState, replaceState: history.replaceState }
      for (const method of ['pushState', 'replaceState'] as const) {
        history[method] = function (this: unknown, ...args: any[]): void {
          originals[method].apply(this, args)
          report()
        }
      }
      listeners.push(() => {
        history.pushState = originals.pushState
        history.replaceState = originals.replaceState
      })
    }

    detach = () => {
      for (const unsubscribe of listeners) {
        try {
          unsubscribe()
        }
        catch {
          /** Navigation can invalidate the old document's window or history; release the remaining subscriptions. */
        }
      }
    }
  }

  function onLoad(): void {
    if (disposed)
      return
    detach?.()
    detach = undefined
    subscribe()
    report()
  }

  iframe.addEventListener('load', onLoad)
  subscribe()
  report()

  return () => {
    if (disposed)
      return
    disposed = true
    iframe.removeEventListener('load', onLoad)
    detach?.()
    detach = undefined
  }
}
