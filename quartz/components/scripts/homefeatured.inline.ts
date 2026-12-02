// Homepage featured slot: one piece on show at a time, its looping preview
// matched to the site theme. Without JS the first piece's still stays up.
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

  const sync = () => {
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
      video.play().catch(() => {})
    })
  }

  const handlers = picks.map((pick, i) => {
    const onClick = () => {
      current = i
      sync()
    }
    pick.addEventListener("click", onClick)
    return () => pick.removeEventListener("click", onClick)
  })
  document.addEventListener("themechange", sync)
  window.addCleanup(() => {
    handlers.forEach((off) => off())
    document.removeEventListener("themechange", sync)
  })
  sync()
})
