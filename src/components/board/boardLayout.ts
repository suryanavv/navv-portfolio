// The board's sizing maths, as one pure, self-contained function (no imports, no closures).
// Board.tsx calls it on every resize; the pre-rendered HTML also runs it in a tiny inline
// script while the page is still parsing, so the board has its final size before the first
// paint and nothing below it shifts when JavaScript arrives.

export type BoardMetrics = {
  // Ways to set the name, best first: each is the width (in LEDs) of every line. The first one
  // that keeps the LEDs at least `minPitch` px wins; the last is used if none do.
  nameOptions: { lineWs: number[]; minPitch: number; maxPitch: number }[]
  roleW: number
  placeW: number
  statusW: number // lamp + "Available", 0 when not available
  secondsW: number // "00:00:00"
  greetingW: number // widest greeting bitmap
  greetingRows: number
  capRows: number // Doto capital height in LEDs
}

export type BoardLayout = {
  name: { pitch: number; cols: number; rows: number; pad: number; option: number }
  small: { pitch: number; cols: number; pad: number }
  greetingRows: number
  statusRows: number
  statusLayout: "one-row" | "no-place" | "two-rows"
  showSeconds: boolean
}

export function boardLayout(avail: number, k: BoardMetrics): BoardLayout {
  const PAD = 1 // empty LED rows above and below content in every module
  const EDGE_PX = 14 // left/right inset, kept equal across modules with different pitches
  const NAME_LINE_GAP = 2
  const GAP = 8

  function fit(cols: number, max: number) {
    return Math.max(2.5, Math.min(max, Math.floor((avail / (cols + 4)) * 2) / 2))
  }

  // Name: the biggest LEDs. Take the first way of setting it that stays large enough.
  let option = k.nameOptions.length - 1
  let namePitch = 0
  for (let i = 0; i < k.nameOptions.length; i++) {
    const o = k.nameOptions[i]
    const p = fit(Math.max.apply(null, o.lineWs), o.maxPitch)
    if (p >= o.minPitch || i === k.nameOptions.length - 1) {
      option = i
      namePitch = p
      break
    }
  }
  const lines = k.nameOptions[option].lineWs.length
  const nameRows = lines * k.capRows + (lines - 1) * NAME_LINE_GAP + PAD * 2

  // Greeting and status panels share a smaller pitch, up to 3px per LED.
  const smallPitch = Math.max(1.5, Math.min(3, Math.floor((avail / (k.roleW + 10)) * 4) / 4))
  const smallCols = Math.floor(avail / smallPitch)
  const smallPad = Math.max(2, Math.round(EDGE_PX / smallPitch))

  const statusLayout: BoardLayout["statusLayout"] =
    smallPad * 2 + k.roleW + k.placeW + k.statusW + GAP * 2 <= smallCols
      ? "one-row"
      : smallPad * 2 + k.roleW + k.statusW + GAP <= smallCols
        ? "no-place"
        : "two-rows"

  return {
    name: {
      pitch: namePitch,
      cols: Math.floor(avail / namePitch),
      rows: nameRows,
      pad: Math.max(1, Math.round(EDGE_PX / namePitch)),
      option: option,
    },
    small: { pitch: smallPitch, cols: smallCols, pad: smallPad },
    greetingRows: k.greetingRows + PAD * 2,
    statusRows: statusLayout === "two-rows" && k.statusW > 0 ? k.capRows * 2 + 3 + PAD * 2 : k.capRows + PAD * 2,
    statusLayout: statusLayout,
    showSeconds: smallPad * 2 + k.greetingW + 8 + k.secondsW <= smallCols,
  }
}

/** Inline script for the pre-rendered HTML: sizes the three panels before the first paint. */
export function boardSizerScript(k: BoardMetrics) {
  return (
    "(function(){var s=document.currentScript&&document.currentScript.previousElementSibling;" +
    "if(!s)return;var w=s.clientWidth;if(!w)return;" +
    "var L=(" + boardLayout.toString() + ")(w," + JSON.stringify(k) + ");" +
    "function z(e,p,c,r){if(e){e.style.width=c*p+'px';e.style.height=r*p+'px'}}" +
    "var m=s.children;z(m[0],L.small.pitch,L.small.cols,L.greetingRows);" +
    "z(m[1],L.name.pitch,L.name.cols,L.name.rows);z(m[2],L.small.pitch,L.small.cols,L.statusRows)})()"
  )
}
