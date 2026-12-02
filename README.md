# Read & Fill (`readandfill.com`)

**Private, browser-based accessible PDF reader and form filler** built for low-vision, blind, and screen-reader users.

## Why Read & Fill?
Most PDFs—especially medical intake packets, legal notices, and flat blank-line forms—are painful or impossible to navigate with low vision or a screen reader. Read & Fill opens any PDF locally inside your browser and turns it into:
- A **large-print, high-contrast, keyboard-navigable form** (Whole Document, One-at-a-Time Focus Mode, or Reading Only)
- An **on-device Read Aloud reader** (with local-only voices, voice speed control, Pause/Resume, and Back/Forward 15s)
- **Accessible offline exports** (Dark-Mode `.html` and Plain Text `.txt` for Braille displays & screen readers)
- A **filled-out original PDF** with all your answers neatly placed back onto the lines—verified in a **High-Contrast Dark Mode PDF preview** before downloading or printing.

## 100% Private & Verifiable
- **Zero uploads, zero servers, zero tracking, zero accounts.**
- Enforces `Content-Security-Policy: connect-src 'none'` on the app page so the browser physically blocks outgoing requests.
- Filters speech synthesis strictly to local on-device voices (`voice.localService === true`).
- Works completely offline / in **Airplane Mode** after first load (PWA).

## Architecture
100% static HTML, CSS, and vanilla JavaScript with vendored offline copies of `pdf.js` and `pdf-lib` (`vendor/`). No build step required.

## License
MIT
