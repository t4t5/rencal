import {
  cleanup,
  createMotion,
  linkedSignal,
  type LayoutAnimationAnimation,
  type MotionOptions,
  type MotionSpec,
  type OverlayPosition,
  type Placement,
  signal,
} from "nsh"

// The compose field and the draft underneath it share Tailwind's ease-out curve.
export const COMPOSE_ANIMATION = {
  type: "bezier",
  bezier: [0, 0, 0.2, 1],
  duration: 200,
} satisfies LayoutAnimationAnimation

// Popups grow from the edge closest to the trigger.
const from = {
  bottom: { origin: "origin-top", slide: "-translate-y-2", x: 0, y: -8 },
  top: { origin: "origin-bottom", slide: "translate-y-2", x: 0, y: 8 },
  right: { origin: "origin-left", slide: "-translate-x-2", x: -8, y: 0 },
  left: { origin: "origin-right", slide: "translate-x-2", x: 8, y: 0 },
}

export const popTransition = (side: Placement = "bottom") =>
  `transition duration-150 ease-initial ${from[side].origin}`
export const POP_END = "opacity-0 scale-95"
export const popStart = (side: Placement = "bottom") => `${POP_END} ${from[side].slide}`

export const DIALOG_POP: MotionSpec = {
  duration: 200,
  easing: "ease",
  keyframes: { scale: [0.95, 1] },
}

/** Where `popIn(side)` starts. */
export function popFrom(side: Placement) {
  const { x, y } = from[side]
  return { opacity: 0, scale: 0.95, translateX: x, translateY: y }
}

export function popIn(side: Placement): MotionSpec {
  const start = popFrom(side)
  return {
    duration: 150,
    easing: "ease",
    keyframes: {
      opacity: [start.opacity, 1],
      scale: [start.scale, 1],
      translateX: [start.translateX, 0],
      translateY: [start.translateY, 0],
    },
  }
}

// A played motion leaves an identity transform behind, and on macOS NSH hosts a
// field's editor outside its view under any transform: the app's keys (Tab,
// Backspace, Escape) don't reach a field there. So the style is bound only
// until the latest play has finished.
export function createSettlingMotion(options: {
  initial?: MotionOptions["initial"]
  open?: () => boolean
}) {
  const motion = createMotion({ initial: options.initial })
  // Overlays mount once per entrance. A retained dialog reuses its motion
  // and needs the transform attached again each time it opens.
  const settled = linkedSignal(() => {
    options.open?.()
    return false
  })
  let gone = false
  let plays = 0
  cleanup(() => {
    gone = true
  })
  return {
    motion,
    settled: () => settled(),
    get style() {
      return settled() ? {} : motion.style
    },
    play(spec: MotionSpec) {
      const play = ++plays
      return motion.play(spec).then((result) => {
        if (!gone && play === plays) settled.set(true)
        return result
      })
    },
  }
}

// Raw overlays have no starting class. Wait for their actual side, then play
// once: editing a field can resize or reposition an already open popup.
export function createOverlayPop() {
  const pop = createSettlingMotion({ initial: { opacity: 0 } })
  const origin = signal<string | null>(null)
  return {
    origin,
    get style() {
      return pop.style
    },
    onPosition({ placement }: OverlayPosition) {
      if (origin()) return
      origin.set(from[placement].origin)
      void pop.play(popIn(placement))
    },
  }
}
