// Homepage featured slot: one piece on show at a time, its looping preview
// matched to the site theme. It moves on to the next piece every few seconds,
// and holds while the reader hovers, focuses or leaves the tab.
// Without JS the first piece's still stays up.
document.addEventListener("nav", () => {
  const root = document.querySelector<HTMLElement>(".tg-feat")
  if (!root) return
  const items = [...root.querySelectorAll<HTMLElement>(".tg-feat-item")]
  const picks = [...root.querySelectorAll<HTMLButtonElement>(".tg-feat-pick")]
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches
  let current = Math.max(
    0,
    items.findIndex((el) => el.classList.contains("is-on")),
  )

  const theme = () =>
    document.documentElement.getAttribute("saved-theme") === "light" ? "light" : "dark"

  const sync = (restart = false) => {
    items.forEach((item, i) => {
      const on = i === current
      item.classList.toggle("is-on", on)
      picks[i]?.setAttribute("aria-pressed", String(on))
      const video = item.querySelector<HTMLVideoElement>("video")
      if (!video) return
      if (!on || still) {
        video.pause()
        return
      }
      // Only the piece on show fetches its video, and only in the live theme.
      const src = video.dataset[theme()]
      if (src && video.getAttribute("src") !== src) video.setAttribute("src", src)
      else if (restart) video.currentTime = 0
      video.play().catch(() => {})
    })
  }

  // Long enough to read the caption, short enough to feel like a carousel.
  const DWELL = 5000
  let timer = 0
  let held = false
  const stop = () => {
    window.clearTimeout(timer)
    root.classList.remove("is-cycling")
  }
  const start = () => {
    stop()
    if (held || document.hidden || items.length < 2) return
    // Restart the progress line on the active pick.
    void root.offsetWidth
    root.classList.add("is-cycling")
    timer = window.setTimeout(() => {
      current = (current + 1) % items.length
      sync(true)
      start()
    }, DWELL)
  }
  // Only a mouse resting on the slot or keyboard focus holds it. Touch never
  // does: a finger leaves no reliable "leave" event, so a tap or a scroll
  // would stop the rotation for good.
  const hold = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return
    held = true
    stop()
  }
  const release = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return
    held = false
    start()
  }
  const focusHold = (e: FocusEvent) => {
    if (!(e.target as HTMLElement).matches(":focus-visible")) return
    held = true
    stop()
  }
  const focusRelease = () => {
    if (!held || root.matches(":hover")) return
    held = false
    start()
  }
  const onVisibility = () => (document.hidden ? stop() : start())
  root.addEventListener("pointerenter", hold)
  root.addEventListener("pointerleave", release)
  root.addEventListener("focusin", focusHold)
  root.addEventListener("focusout", focusRelease)
  document.addEventListener("visibilitychange", onVisibility)

  const handlers = picks.map((pick, i) => {
    const onClick = () => {
      current = i
      sync(true)
      start()
    }
    pick.addEventListener("click", onClick)
    return () => pick.removeEventListener("click", onClick)
  })
  const onTheme = () => sync()
  document.addEventListener("themechange", onTheme)
  window.addCleanup(() => {
    stop()
    handlers.forEach((off) => off())
    root.removeEventListener("pointerenter", hold)
    root.removeEventListener("pointerleave", release)
    root.removeEventListener("focusin", focusHold)
    root.removeEventListener("focusout", focusRelease)
    document.removeEventListener("visibilitychange", onVisibility)
    document.removeEventListener("themechange", onTheme)
  })
  sync()
  start()
})
