# Changelog

## [1.0.0] — 2025-05-29 — Initial Release

### Added
- Full React 18 + Vite + Tailwind CSS project setup
- PWA manifest (installable on mobile)
- 21 source files across 9 feature modules

#### Components
- `AuthPage` — Login with role selector (Renter/Agency/Admin) + 3-step registration with document upload
- `CarBrowse` — Car grid with category/city/price filters + interactive Morocco map with city pins
- `Checkout` — 4-step booking flow: summary → payment method → card details → receipt
- `AgencyDashboard` — Full agency back-office (overview, fleet, availability calendar, requests, earnings)
- `AdminDashboard` — Platform back-office (KPIs, agencies, users, vehicles, bookings, reports, flagged)
- `RenterProfile` — 5-tab profile (overview, bookings, reviews, documents, settings)
- `AgencyProfile` — Public agency page (about, fleet table, reviews, documents, actions)
- `ReviewsSection` — Star ratings with summary bars, helpful votes, write review, agency reply
- `DocumentUpload` — Drag-drop KYC upload with verified/pending/rejected status (renter, agency, vehicle)
- `NotificationsPanel` — Filterable notification feed (bookings, messages, offers, payments)
- `ChatNegotiate` — Live chat + inDrive-style negotiation panel with counter-offer timeline
- `Shared` — 14 reusable UI components (Badge, Button, Input, Card, Modal, Avatar, StarRating, etc.)

#### API
- `endpoints.js` — Full REST API client: 11 modules, 40+ typed methods

#### Hooks
- `useAuth` — JWT auth context with login/logout/register + localStorage persistence
- `useBooking` — Booking CRUD hook
- `useNegotiation` — Negotiation flow hook (create, counter, accept, decline)
- `useToast` — Toast notification hook

#### Context
- `AppContext` — Global page/toast/modal state

#### Utils
- `constants.js` — Cities, categories, fuel types, status enums
- `helpers.js` — Date, price (calcTotal, formatMAD), validation, localStorage utilities

#### Config
- Vite config, Tailwind config, PostCSS config
- `.env.example`, `.gitignore`
- Comprehensive `README.md` with quickstart, structure, API docs, hooks guide
