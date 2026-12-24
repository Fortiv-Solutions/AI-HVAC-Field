# Callout: requirements and checklist

## How the reference was inspected

The live demo path (`/templates/…`) is closed to user-directed AI agents in the
site's `robots.txt`, and requests to it are redirected to the product page. The
inspection therefore used only the public product page (`/t/callout`): its copy
and FAQ, six published screenshots (1440 px and phone) and a 16 s preview video.

| Screen | Evidence | Confidence |
| --- | --- | --- |
| Today | Desktop shot, phone shot, video | Observed |
| Pipeline | Screenshot | Observed |
| Schedule (day) | Screenshot | Observed |
| Invoices (open) | Screenshot | Observed |
| Customers | Screenshot | Observed |
| Schedule (week), Invoices (paid) | Toggle visible, content not | Inferred |
| Quotes, Service plans, Reports | Navigation item and count only | Inferred |
| Technician phone view | FAQ: "the day's jobs, directions, a checklist and notes" | Inferred |
| Tenth screen | "10 screens" stated, not named | Unknown; Settings and a customer quote page are built |

## Facts carried over

- Fixed demo clock: Thursday 14 January 2027, 10:40.
- Eight sections. Counts: Pipeline 31, Quotes 6, Invoices 6, Service plans 4.
- 142 customers: 3 late, 4 due for service, 135 others.
- Six pipeline stages: New lead, Quoted, Scheduled, On site, To invoice, Invoiced.
- Every page opens with a two-tone headline: the fact, then what needs doing.
- Isometric buildings carry state: outline = new lead, lit windows = booked,
  glowing = technician on site, copper = done or unpaid.
- Two colour modes. Phone layout with five bottom tabs.

## Deliberate changes from the reference (requested in the brief)

- Pages move from the top navigation to a sectioned, collapsible left sidebar. The header
  holds what is used on every page: search, assistant, notifications and New job.
- Global search, job side panel, settings and customer quote page are added.
- Initials replace staff photographs. No reference code or artwork is reused.
- Light mode is the default and dark mode is an option. A dark theme saved by an earlier
  version is reset to light once.
- Scrollbars are hidden. A fade at the edge shows that there is more to scroll.
- Branches, roles, approvals, parts and stock, activity and notifications are added.
  They are not in the reference.
- The assistant and everything built on it are added. They are not in the reference.

## Relationships

Customer 1-n Job; Job 0-1 Quote; Job 0-1 Invoice; Technician 1-n Job;
Customer 0-1 Service plan; Customer 1-n Equipment; Branch 1-n Customer;
Person n-1 Role; Order n-n Part; Job n-n Part used. All totals, counts,
headlines, map states and charts are derived from these records.

## Rules

- Late = sent, unpaid and past due. Terms default to 14 days.
- Going cold = sent quote with no contact for 5 or more days.
- To chase = late invoices and cold quotes not contacted today.
- Dispatch suggestion = earliest technician gap long enough for the job, then nearest.
- Quotes over $4,000 and orders over $1,000 need approval from someone whose role allows
  it. Both limits can be changed. Moving or booking the job cannot skip a waiting quote.
- There is always at least one admin.
- A branch filters customers, jobs, quotes and invoices. Technicians serve every branch,
  so booking conflicts are checked across all of them.
- Parts cannot be moved or used beyond what a place holds. An order is received once.
- Undo keeps the original activity entry and adds one that says it was undone.
- Finishing a job creates a draft invoice. Accepting a quote makes it ready to book.

## Assistant

- It only suggests. Bookings, reminders, orders, jobs and quotes wait for a person's yes,
  are checked against the records again at that moment, and are recorded as one step.
- It sees the chosen branch and follows the role. Approving requests, deleting and
  cancelling are for people only.
- Chance of winning a quote = share of past quotes, still open at the same age, that were
  won. Shown only with 20 or more to compare.
- Money expected = unpaid invoices, weighted by how fast past invoices of the same age
  were paid.
- Another person or branch starts a new conversation. Conversations are not saved.

## Where buttons go

- Page heading, right: the view switch, then the one create button.
- Row below: search and filters on the left, count and Export at the right end. Reports has
  no such row, so Export sits in the heading.
- An open record: its actions come first, as one main button, one second button and a menu.
- Solid dark is for the one main action of a view. New job in the header is the exception,
  because it belongs to the whole app.
- Dialogs: Cancel, then the main action, at the right. Removing sits alone at the left.
- Selected rows: clear on the left, actions on the right.

## Design system

- Instrument Sans variable. Scale 12 / 13 / 14 / 16 / 22 / 30.
- Near-black neutral surfaces, one copper accent reserved for "needs attention"
  and live heat; off-white primary button. Light mode has its own steps.
- Hairline structure, 8 px controls, 12 px panels, shadow only on floating layers.
- Signature: the isometric neighbourhood and the cut-open building.

## Checklist

Ticked after the browser tests passed and the page was reviewed on screen.

- [x] Shell: sections, active states, counts, collapse to icons, phone tabs, More
- [x] Search everything (Ctrl K): customers, jobs, quotes, invoices, pages, actions
- [x] Today: money waiting, chase list, neighbourhood map, dispatch card, crew
- [x] Pipeline: six stages, drag and drop, stage menu, search, technician filter
- [x] Schedule: day and week, drag to retime or reassign, gap suggestion, unassigned
- [x] Quotes: open, won, lost, editor, follow up, accept, lose, customer page
- [x] Invoices: open, paid, send, remind, mark paid, reopen, edit, print
- [x] Customers: groups, search, cut-open building, equipment, jobs, notes, add, edit, delete
- [x] Service plans: due visits, booking, visits by month, members, join, change, cancel
- [x] Reports: period, month filter, chart or table, work, technicians, aging equipment, export
- [x] Technician view: directions, call, checklist, notes, drive, arrive, finish
- [x] Settings: company, team, work and prices, appearance, data
- [x] Collapsed sidebar: equal centred targets, count badges, labels on hover
- [x] Branches: switcher, filtered pages, records from another branch, add, edit, remove
- [x] People and roles: view as another person, editable permissions, hidden pages and actions
- [x] Approvals: send for approval, approve, send back with a note, limits
- [x] Parts and stock: levels by place, orders, receiving, moving, parts used on a job
- [x] Activity: who changed what, filters, links to the record
- [x] Notifications: unread count, open, mark all read
- [x] Invoices in bulk: select, remind, mark paid, export, undo
- [x] Assistant: ask, approve one or several, edit, skip, undo, offline, roles, phone
- [x] Plan for today, job from a pasted message, message writer, customer summary,
      technician brief, chance of winning, money expected
- [x] Claude connection: key check, answers, tools, refusal, disconnect (service simulated)
- [x] Keyboard shortcuts, which can be turned off
- [x] Records saved by an earlier version are upgraded, not lost
- [x] Loading, empty, success, error, offline and missing-record states
- [x] Automated WCAG AA checks at 390 and 1440 px, overflow checks at 390, 1024 and 1440 px

Not compared: pages the reference shows only in its live demo (see the table above).
Not covered by a test: the real Anthropic service, print output, keyboard drag and drop, screen readers, Safari and Firefox.
