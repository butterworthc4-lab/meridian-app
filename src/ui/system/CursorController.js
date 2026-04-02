const CROSSHAIR_MODE = "crosshair"
const POINTER_MODE = "pointer"
const DEFAULT_MODE = POINTER_MODE
const STYLE_ELEMENT_ID = "meridian-cursor-controller-style"
const BODY_CLASS_CROSSHAIR = "meridian-cursor-crosshair"
const BODY_CLASS_POINTER = "meridian-cursor-pointer"
const CROSSHAIR_OVERLAY_ID = "meridian-crosshair-overlay"

const NEON_POINTER_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
  <path
    d="M6 4 L6 25 L11 20 L15 28 L18 26 L14 18 L23 18 Z"
    fill="rgba(0,255,136,0.08)"
    stroke="#00ff88"
    stroke-width="2"
    stroke-linejoin="miter"
  />
</svg>
`.trim()

const NEON_POINTER_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  NEON_POINTER_SVG
)}") 16 16, auto`

let activeController = null

function ensureStyleElement() {
  if (typeof document === "undefined") {
    return null
  }

  let styleElement = document.getElementById(STYLE_ELEMENT_ID)
  if (styleElement) {
    return styleElement
  }

  styleElement = document.createElement("style")
  styleElement.id = STYLE_ELEMENT_ID
  styleElement.textContent = `
    :root {
      --meridian-pointer-cursor: ${NEON_POINTER_CURSOR};
    }

    body.${BODY_CLASS_CROSSHAIR},
    body.${BODY_CLASS_CROSSHAIR} * {
      cursor: none !important;
    }

    body.${BODY_CLASS_POINTER},
    body.${BODY_CLASS_POINTER} * {
      cursor: var(--meridian-pointer-cursor) !important;
    }

    #${CROSSHAIR_OVERLAY_ID} {
      transition: opacity 120ms ease;
    }

    body.${BODY_CLASS_CROSSHAIR} #${CROSSHAIR_OVERLAY_ID} {
      display: block !important;
      visibility: visible !important;
      opacity: 1 !important;
    }

    body.${BODY_CLASS_POINTER} #${CROSSHAIR_OVERLAY_ID} {
      display: none !important;
      visibility: hidden !important;
      opacity: 0 !important;
    }
  `

  document.head.appendChild(styleElement)
  return styleElement
}

function normalizeMode(mode) {
  return mode === POINTER_MODE ? POINTER_MODE : CROSSHAIR_MODE
}

function isEditableTarget(target) {
  if (!(target instanceof HTMLElement)) {
    return false
  }

  const tagName = target.tagName
  return (
    target.isContentEditable ||
    tagName === "INPUT" ||
    tagName === "TEXTAREA" ||
    tagName === "SELECT"
  )
}

export function createCursorController() {
  if (activeController) {
    return activeController
  }

  if (typeof document === "undefined") {
    return {
      toggle() {},
      setMode() {},
      getMode() {
        return DEFAULT_MODE
      },
      destroy() {}
    }
  }

  ensureStyleElement()

  let currentMode = DEFAULT_MODE

  const applyMode = (mode) => {
    currentMode = normalizeMode(mode)
    document.body.classList.toggle(
      BODY_CLASS_CROSSHAIR,
      currentMode === CROSSHAIR_MODE
    )
    document.body.classList.toggle(
      BODY_CLASS_POINTER,
      currentMode === POINTER_MODE
    )
  }

  const handleKeyDown = (event) => {
    if (event.defaultPrevented || event.repeat || isEditableTarget(event.target)) {
      return
    }

    if (event.key?.toLowerCase() !== "c") {
      return
    }

    activeController?.toggle()
  }

  window.addEventListener("keydown", handleKeyDown)
  applyMode(DEFAULT_MODE)

  activeController = {
    toggle() {
      applyMode(currentMode === CROSSHAIR_MODE ? POINTER_MODE : CROSSHAIR_MODE)
    },

    setMode(mode) {
      applyMode(mode)
    },

    getMode() {
      return currentMode
    },

    destroy() {
      window.removeEventListener("keydown", handleKeyDown)
      document.body.classList.remove(BODY_CLASS_CROSSHAIR, BODY_CLASS_POINTER)
      activeController = null
    }
  }

  return activeController
}

export default createCursorController
