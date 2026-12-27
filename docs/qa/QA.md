# ApprovalDesk visual QA

Date: Saturday Dec 26, 2026, about 6:47 PM ET
URL: http://127.0.0.1:4173/ (production `next start`)
HTTP: 200
CSS: 200

## Viewports

| Viewport | File | Result |
| --- | --- | --- |
| Desktop 1440×900 | docs/qa/desktop-hero-1440x900.png | PASS. Split inbox, $4,850 vendor PO selected, amber Policy #P-04 banner visible. |
| Desktop 1440×900 | docs/qa/desktop-1440x900.png | PASS. Same hero state. |
| Tablet 768×1024 | docs/qa/tablet-768x1024.png | PASS with WARN. Two-pane layout stays readable, but the queue column is narrow and card text wraps. |
| Mobile 390×844 | docs/qa/mobile-390x844.png | PASS. Single-column queue, metric chips wrap, tabs scroll. Inspector opens after tapping a card. |

## BLOCK vs WARN

BLOCK:
- None.

WARN:
- Tablet 768 keeps the desktop split, so queue cards wrap more than on 1440.
- Impact tab can sit past the right edge of the mobile tab row and needs a horizontal scroll.
- Owner sign-in UI is not shown in demo mode. Cognito email auth is defined in the backend, and the demo stays usable without AWS.

## Checks

- `npm run typecheck`: pass
- `npm run build`: pass
- No public GitHub repo created and nothing pushed.
