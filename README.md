# Bilingual Form Filler (English & አማርኛ)

A deployment-ready Chrome/Edge/Brave Manifest V3 form-filler extension modeled after **Fake Filler**, with automatic per-question **Amharic (አማርኛ)** and **English** detection.

## Features
- **Per-Question / Per-Form Auto-Detection (`Auto (Smart)`)**: Detects Ethiopic script in field labels, placeholders, nearby question containers (`[role="listitem"]`, `[role="heading"]`, `fieldset`, etc.), and surrounding `<form>` text — even when inputs use Latin `name="firstName"` attributes or `<html lang="en">`.
- **Manual Language Overrides**: Choose **Auto (Smart)**, **Amharic**, or **English** as your default mode, or use **Fill Amharic** / **Fill English** in the popup, context menu, or `Alt+Shift+A`.
- **Consistent Form Persona**: Generates matching `firstName`, `lastName`, `fullName`, `username`, `email`, and `confirmEmail` within each fill pass, plus matching `password` and `confirmPassword`.
- **Fake Filler-Style Custom Rules Engine**: Ordered keyword & `/regex/` matching across `label`, `placeholder`, `aria-label`, `name`, `id`, `autocomplete`, and `class`, with Ethiopian-specific fields (`subcity`/`ክፍለ ከተማ`, `woreda`/`ወረዳ`, `kebele`/`ቀበሌ`, `zone`/`ዞን`, `nationalId`/`ፋይዳ`, `tin`/`ቲን`, `licensePlate`/`ታርጋ`, `bank`/`ባንክ`, `university`/`ዩኒቨርሲቲ`, `ethiopianDate`/`ቀን/ወር/ዓ.ም`), plus social/dev handles (`telegram`, `linkedin`, `github`) and Luhn-valid QA test cards.
- **Undo, Empty-Only Fill & Stats**: Right-click or use the popup to **Undo Last Fill**, **Fill Empty Fields Only**, highlight newly filled inputs, and track total fields filled.
- **Modern Framework Compatible**: Uses native prototype `value`/`checked` setters (with `document.execCommand('insertText')` fallback) and dispatches `focus`, `input`, `change`, and `blur` events for **React, Vue, Angular, Svelte**, Shadow DOM, and custom `[role="combobox"]` / `[aria-haspopup="listbox"]` dropdowns.
- **Safe & Constraint-Aware**: Skips CAPTCHAs, honeypots, hidden, disabled, `readonly`, `aria-hidden`, and `inert` fields; respects `minlength`, `maxlength`, `min`, `max`, `step`, and `pattern`; supports **Ignored Domains** (including `*.domain.com` wildcards).

## Install Locally (Load Unpacked)
1. Open `chrome://extensions` (or `edge://extensions`).
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select this repository folder.
4. Open `demo/test-forms.html` (enable **Allow access to file URLs** in extension details, or serve locally via `python -m http.server 8080`) and press `Alt+Shift+F`.

## Keyboard Shortcuts
- `Alt+Shift+F` — Fill all forms (Auto-detect EN / አማርኛ per question)
- `Alt+Shift+A` — Fill all forms in Amharic (አማርኛ)
- Customize shortcuts at `chrome://extensions/shortcuts`.

## Testing & Packaging for Chrome Web Store
Run unit tests:
```bash
npm test
```

Build deployment `.zip` (`dist/bilingual-form-filler-v1.1.0.zip`):
```bash
npm run package
```
