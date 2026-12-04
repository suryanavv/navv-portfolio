import { useLayoutEffect, useRef, useState } from "react"
import { GREETINGS, GREETING_ROWS } from "./glyphs"
import { blank, blit, dotoText, dotoWidth, fromRows, hjoin, LAMP, DOTO_CAP_ROWS, type Bitmap } from "./bitmap"
import { LedModule } from "./LedModule"
import { boardLayout, boardSizerScript, type BoardMetrics } from "./boardLayout"
import "./board.css"

type BoardProps = {
  name: string
  /** Preferred line break for the name when one line would be too small, e.g. ["Surya Naveen", "Veeravalli"]. */
  nameLines?: string[]
  role: string
  /** "Andhra Pradesh, India": the board shows the part before the first comma. */
  place: string
  available: boolean
  className?: string
}

const PAD = 1 // empty LED rows above and below content in every module
const CYCLE_MS = 4000
const WIPE_MS = 300
const BOOT_MS = 900
const FRAME_MS = 32
const BOOT_BAND = 8 // columns of "warming up" noise at the boot frontier
const BOOT_KEY = "board-booted"
const STATUS_GAP = 3 // empty LEDs between the lamp and "Available"
const NAME_LINE_GAP = 2 // empty LED rows between stacked name lines
const GREETING_BITMAPS = GREETINGS.map((g) => fromRows(g.rows))
const GREETING_MAX_W = Math.max(...GREETING_BITMAPS.map((b) => b.w))
const TELUGU = Math.max(0, GREETINGS.findIndex((g) => g.lang === "te"))
// English → Hindi → Telugu, three times round, ending on Telugu.
const AUTO_STEPS = GREETINGS.length * 3 - 1
// Baseline of the Latin greeting inside its 16-row bitmap (bottom lit row), used to sit the clock on it.
const GREETING_BASELINE_ROW = 13

// The ways the name can be set on the board, best first: one line, the preferred two-line
// break, then one word per line (narrow phones).
function nameSettings(name: string, nameLines?: string[]) {
  const words = name.split(/\s+/).filter(Boolean)
  const options = [{ lines: [name], minPitch: 8, maxPitch: 10 }]
  if (nameLines && nameLines.length > 1) options.push({ lines: nameLines, minPitch: 5, maxPitch: 9 })
  if (words.length > 1) options.push({ lines: words, minPitch: 0, maxPitch: 7 })
  return options
}

// Everything the sizing maths needs, in LEDs. Widths only: Doto is a fixed grid, so this never
// waits for the font, and it's identical on the server and in the browser.
function boardMetrics(name: string, nameLines: string[] | undefined, role: string, placeShort: string, available: boolean): BoardMetrics {
  return {
    nameOptions: nameSettings(name, nameLines).map((o) => ({ lineWs: o.lines.map(dotoWidth), minPitch: o.minPitch, maxPitch: o.maxPitch })),
    roleW: dotoWidth(role),
    placeW: dotoWidth(placeShort),
    statusW: available ? LAMP.w + STATUS_GAP + dotoWidth("Available") : 0,
    secondsW: dotoWidth("00:00:00"),
    greetingW: GREETING_MAX_W,
    greetingRows: GREETING_ROWS,
    capRows: DOTO_CAP_ROWS,
  }
}

const timeFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
})

function istTime(withSeconds: boolean) {
  const t = timeFormat.format(new Date())
  return withSeconds ? t : t.slice(0, 5)
}

// Cheap deterministic noise for the boot shimmer.
function noise(x: number, y: number, frame: number) {
  let h = (x * 374761393 + y * 668265263 + frame * 2246822519) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295
}

type CLayout = "one-row" | "no-place" | "two-rows"

export default function Board({ name, nameLines, role, place, available, className = "" }: BoardProps) {
  const frameRef = useRef<HTMLDivElement>(null)
  const stackRef = useRef<HTMLDivElement>(null)
  const aRef = useRef<HTMLDivElement>(null)
  const bRef = useRef<HTMLDivElement>(null)
  const cRef = useRef<HTMLDivElement>(null)
  const greetButtonRef = useRef<HTMLButtonElement>(null)
  const advanceRef = useRef<() => void>(() => {})
  const [caption, setCaption] = useState<string | null>(null)

  const placeShort = place.split(",")[0].trim()

  // Layout effect: the panels get their final size before the first paint, so the board
  // never pushes the page down (no layout shift), even though lighting waits for the font.
  useLayoutEffect(() => {
    const frame = frameRef.current!
    const stack = stackRef.current!
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const modA = new LedModule(aRef.current!)
    const modB = new LedModule(bRef.current!)
    const modC = new LedModule(cRef.current!)

    let ready = false
    let destroyed = false
    let greeting = reduceMotion ? TELUGU : 0
    let previous = greeting
    let steps = 0
    let autoCycle = !reduceMotion
    let paused = false
    let wipeStart = -1
    let bootStart = -1
    let raf = 0
    let lastFrame = 0
    let bootTargets: Bitmap[] | null = null
    let wipeTargets: Bitmap[] | null = null
    let cycleTimer = 0
    let clockTimer = 0
    let captionTimer = 0
    let showSeconds = true
    let cLayout: CLayout = "one-row"
    let padA = 4
    let padB = 2
    let padC = 4
    let lines: string[] = [name]

    // ---------- composition ----------
    const composeA = (index: number | null): Bitmap => {
      const bmp = blank(modA.cols, modA.rows)
      if (index !== null) blit(bmp, GREETING_BITMAPS[index], padA, PAD)
      // Without seconds (narrow boards) the colon blinks each second, as station clocks do.
      const time = istTime(showSeconds)
      const blinkOff = !showSeconds && !reduceMotion && new Date().getSeconds() % 2 === 1
      const clock = dotoText(blinkOff ? time.replace(":", " ") : time)
      blit(bmp, clock, modA.cols - padA - clock.w, PAD + GREETING_BASELINE_ROW - (DOTO_CAP_ROWS - 1))
      return bmp
    }

    const composeB = (): Bitmap => {
      const bmp = blank(modB.cols, modB.rows)
      lines.forEach((line, i) => blit(bmp, dotoText(line), padB, PAD + i * (DOTO_CAP_ROWS + NAME_LINE_GAP)))
      return bmp
    }

    const statusBitmap = () => hjoin([LAMP, dotoText("Available")], STATUS_GAP)

    const composeC = (): Bitmap => {
      const bmp = blank(modC.cols, modC.rows)
      const roleBmp = dotoText(role)
      const status = available ? statusBitmap() : null
      blit(bmp, roleBmp, padC, PAD)
      if (cLayout === "two-rows") {
        if (status) blit(bmp, status, padC, PAD + DOTO_CAP_ROWS + 3)
        return bmp
      }
      if (status) blit(bmp, status, modC.cols - padC - status.w, PAD)
      if (cLayout === "one-row") {
        const placeBmp = dotoText(placeShort)
        const left = padC + roleBmp.w
        const right = modC.cols - padC - (status ? status.w : 0)
        blit(bmp, placeBmp, Math.round(left + (right - left - placeBmp.w) / 2), PAD)
      }
      return bmp
    }

    // ---------- layout ----------
    const settings = nameSettings(name, nameLines)
    const metrics = boardMetrics(name, nameLines, role, placeShort, available)

    // Writes sizes only, never reads layout back (reads after writes force a full-page reflow).
    let lastAvail = 0
    const layout = (avail: number) => {
      if (!avail || avail === lastAvail) return false
      lastAvail = avail
      // Widths only: Doto is a fixed grid, so sizing never waits for the font.
      const L = boardLayout(avail, metrics)
      lines = settings[L.name.option].lines
      padB = L.name.pad
      modB.configure(L.name.pitch, L.name.cols, L.name.rows)
      padA = padC = L.small.pad
      showSeconds = L.showSeconds
      cLayout = L.statusLayout
      modA.configure(L.small.pitch, L.small.cols, L.greetingRows)
      modC.configure(L.small.pitch, L.small.cols, L.statusRows)
      const pitchS = L.small.pitch

      // The greeting button covers the greeting area of module A.
      // Module A is the first panel, so it sits at the frame's padding edge (set in CSS).
      const button = greetButtonRef.current
      if (button) {
        button.style.width = `${(padA * 2 + GREETING_MAX_W) * pitchS}px`
        button.style.height = `${modA.rows * pitchS}px`
      }
      return true
    }

    // ---------- drawing ----------
    const drawStatic = () => {
      modA.draw(composeA(greeting))
      modB.draw(composeB())
      modC.draw(composeC())
    }

    const tick = (now: number) => {
      raf = 0
      if (destroyed) return
      let again = false

      // LED boards refresh in steps, so ~30fps is both truer to the object and half the work.
      if (now - lastFrame < FRAME_MS && (bootStart >= 0 || wipeStart >= 0)) {
        raf = requestAnimationFrame(tick)
        return
      }
      lastFrame = now

      if (bootStart >= 0) {
        const t = Math.min(1, (now - bootStart) / BOOT_MS)
        const shimmer = Math.floor(now / 45)
        if (!bootTargets) bootTargets = [composeA(greeting), composeB(), composeC()]
        const mods = [modA, modB, modC]
        mods.forEach((mod, i) => {
          const front = t * (mod.cols + BOOT_BAND)
          mod.reveal(bootTargets![i], front, BOOT_BAND, (x, y) => y >= PAD && y < mod.rows - PAD && noise(x, y, shimmer) < 0.28)
        })
        if (t < 1) again = true
        else {
          bootStart = -1
          bootTargets = null
          // Name and role panels are already painted off-screen; only the clock may have moved on.
          modA.draw(composeA(greeting))
          modB.showRevealed()
          modC.showRevealed()
        }
      } else if (wipeStart >= 0) {
        const t = Math.min(1, (now - wipeStart) / WIPE_MS)
        const region = padA + GREETING_MAX_W + 1
        if (!wipeTargets) wipeTargets = [composeA(previous), composeA(greeting), composeA(null)]
        const [from, to, clockOnly] = wipeTargets
        const phaseIn = t >= 0.5
        // Columns switch off left to right, then the new text switches on left to right.
        const k = Math.floor((phaseIn ? (t - 0.5) * 2 : t * 2) * region)
        modA.draw(
          null,
          (x, y) => {
            const i = y * to.w + x
            if (x >= region) return clockOnly.data[i] === 1
            if (!phaseIn) return x < k ? false : from.data[i] === 1
            return x < k ? to.data[i] === 1 : false
          },
          false,
        )
        if (t < 1) again = true
        else {
          wipeStart = -1
          wipeTargets = null
          modA.draw(composeA(greeting))
        }
      }

      if (again) raf = requestAnimationFrame(tick)
    }

    const animate = () => {
      if (!raf) raf = requestAnimationFrame(tick)
    }

    // ---------- greeting cycle ----------
    const schedule = () => {
      window.clearTimeout(cycleTimer)
      if (!autoCycle || paused || document.hidden) return
      cycleTimer = window.setTimeout(() => {
        steps++
        if (steps >= AUTO_STEPS) autoCycle = false
        advance(false)
      }, CYCLE_MS)
    }

    const advance = (manual: boolean) => {
      if (!ready) return
      previous = greeting
      greeting = (greeting + 1) % GREETINGS.length
      if (manual) {
        autoCycle = false
        window.clearTimeout(cycleTimer)
        setCaption(GREETINGS[greeting].label)
        window.clearTimeout(captionTimer)
        captionTimer = window.setTimeout(() => setCaption(null), 2000)
      }
      if (reduceMotion || bootStart >= 0) {
        modA.draw(composeA(greeting))
      } else {
        wipeStart = performance.now()
        wipeTargets = null
        animate()
      }
      schedule()
    }
    advanceRef.current = () => advance(true)

    // ---------- events ----------
    const onEnter = () => {
      paused = true
      window.clearTimeout(cycleTimer)
    }
    const onLeave = () => {
      paused = false
      schedule()
    }
    const onVisibility = () => (document.hidden ? window.clearTimeout(cycleTimer) : schedule())

    const glintTargets = [modA, modB, modC]
    const onPointerMove = (event: PointerEvent) => {
      if (reduceMotion || event.pointerType !== "mouse") return
      for (const mod of glintTargets) mod.ensureGlint()
      frame.classList.add("is-glinting")
      for (const mod of glintTargets) {
        const rect = mod.root.getBoundingClientRect()
        mod.root.style.setProperty("--gx", `${event.clientX - rect.left}px`)
        mod.root.style.setProperty("--gy", `${event.clientY - rect.top}px`)
      }
    }
    const onPointerLeave = () => frame.classList.remove("is-glinting")

    frame.addEventListener("pointerenter", onEnter)
    frame.addEventListener("pointerleave", onLeave)
    frame.addEventListener("focusin", onEnter)
    frame.addEventListener("focusout", onLeave)
    frame.addEventListener("pointermove", onPointerMove)
    frame.addEventListener("pointerleave", onPointerLeave)
    document.addEventListener("visibilitychange", onVisibility)

    const resizeObserver = new ResizeObserver((entries) => {
      const changed = layout(Math.floor(entries[0].contentRect.width))
      if (changed && ready && bootStart < 0 && wipeStart < 0) drawStatic()
    })
    resizeObserver.observe(stack)
    // One read before first paint so the panels have their size at once (no layout shift).
    layout(stack.clientWidth)

    // ---------- start ----------
    document.fonts.load("900 100px Doto").finally(() => {
      if (destroyed) return
      ready = true
      let booted = false
      try {
        booted = sessionStorage.getItem(BOOT_KEY) === "1"
        sessionStorage.setItem(BOOT_KEY, "1")
      } catch {
        // Storage unavailable: boot every time, which is harmless.
      }
      if (!reduceMotion && !booted) {
        bootStart = performance.now()
        animate()
      } else {
        drawStatic()
      }
      clockTimer = window.setInterval(() => {
        if (bootStart < 0 && wipeStart < 0) modA.draw(composeA(greeting))
      }, 1000)
      schedule()
    })

    return () => {
      destroyed = true
      cancelAnimationFrame(raf)
      window.clearTimeout(cycleTimer)
      window.clearTimeout(captionTimer)
      window.clearInterval(clockTimer)
      resizeObserver.disconnect()
      frame.removeEventListener("pointerenter", onEnter)
      frame.removeEventListener("pointerleave", onLeave)
      frame.removeEventListener("focusin", onEnter)
      frame.removeEventListener("focusout", onLeave)
      frame.removeEventListener("pointermove", onPointerMove)
      frame.removeEventListener("pointerleave", onPointerLeave)
      document.removeEventListener("visibilitychange", onVisibility)
      for (const mod of [modA, modB, modC]) mod.root.replaceChildren()
    }
  }, [name, nameLines, role, placeShort, available])

  return (
    <div className={className}>
      <div ref={frameRef} className="board-frame relative rounded-md p-3 sm:p-4">
        {/* Real text for screen readers and search; the canvases are decoration. */}
        <div className="sr-only">
          <p lang="te">నమస్కారం</p>
          <h1>{name}</h1>
          <p>
            {role}, {place}.{available ? " Available for work." : ""}
          </p>
        </div>

        <div ref={stackRef} className="relative flex flex-col gap-2.5" aria-hidden="true">
          <div ref={aRef} className="led-module" />
          <div ref={bRef} className="led-module" />
          <div ref={cRef} className="led-module" />
        </div>
        {/* Sizes the panels while the pre-rendered page is still parsing (no shift on load). */}
        <script
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: boardSizerScript(boardMetrics(name, nameLines, role, placeShort, available)) }}
        />

        <button
          ref={greetButtonRef}
          type="button"
          onClick={() => advanceRef.current()}
          className="board-greeting-button absolute top-3 left-3 cursor-pointer rounded-sm sm:top-4 sm:left-4"
          aria-label="Show the greeting in the next language"
          style={{ width: 0, height: 0 }}
        />
      </div>

      <p className="board-caption mt-2 h-5 text-sm text-muted" aria-live="polite">
        {caption && (
          <>
            <span className="sr-only">Greeting shown in </span>
            {caption}
          </>
        )}
      </p>
    </div>
  )
}
