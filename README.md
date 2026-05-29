# KhtaarCar — React Frontend

Morocco's Premier Car Rental Platform — Full React Codebase

---

## 🚀 Quick Start

```bash
# 1. Clone / unzip the project
# 2. Install dependencies
npm install

# 3. Copy env file and set your API URL
cp .env.example .env

# 4. Run dev server
npm run dev          # → http://localhost:3000

# 5. Build for production
npm run build
npm run preview
```

---

## 📁 Project Structure

```
khtaarcar_react/
├── public/
│   └── manifest.json           # PWA manifest
├── src/
│   ├── api/
│   │   └── endpoints.js        # ALL REST API calls (11 modules, 40+ methods)
│   ├── components/
│   │   ├── auth/
│   │   │   └── AuthPage.jsx         # Login + 3-step register + role selector
│   │   ├── browse/
│   │   │   └── CarBrowse.jsx        # Car grid + Morocco map view with pins
│   │   ├── checkout/
│   │   │   └── Checkout.jsx         # 4-step booking: summary→payment→details→receipt
│   │   ├── agency/
│   │   │   ├── AgencyDashboard.jsx  # Overview, fleet, calendar, requests, earnings
│   │   │   ├── AddCar.jsx           # 4-step add vehicle form + revenue estimator
│   │   │   └── AddCompany.jsx       # Full agency registration form + docs upload
│   │   ├── admin/
│   │   │   └── AdminDashboard.jsx   # 7-tab back-office: KPIs, agencies, users, flags
│   │   ├── profile/
│   │   │   ├── RenterProfile.jsx    # 5-tab renter profile (bookings, docs, settings)
│   │   │   └── AgencyProfile.jsx    # Public agency page with fleet + quick actions
│   │   ├── reviews/
│   │   │   └── ReviewsSection.jsx   # Star ratings, helpful votes, write + reply
│   │   ├── documents/
│   │   │   └── DocumentUpload.jsx   # Drag-drop upload, verified/pending/rejected UI
│   │   ├── notifications/
│   │   │   └── NotificationsPanel.jsx # Filterable feed, mark read, dismiss
│   │   ├── chat/
│   │   │   └── ChatNegotiate.jsx    # Live chat + inDrive negotiation panel
│   │   └── shared/
│   │       └── index.jsx            # Badge, Button, Input, Card, Modal, StarRating…
│   ├── context/
│   │   └── AppContext.jsx           # Global app state (page, toasts, modal)
│   ├── hooks/
│   │   ├── useAuth.js               # JWT auth context (login/logout/register)
│   │   ├── useBooking.js            # Booking CRUD hook
│   │   ├── useNegotiation.js        # Negotiation flow hook
│   │   └── useToast.js              # Toast notification hook
│   ├── utils/
│   │   ├── constants.js             # Cities, categories, status enums
│   │   └── helpers.js               # Date, price, validation, localStorage utils
│   ├── App.jsx                      # Root + nav + page router
│   ├── main.jsx                     # React entry point
│   └── index.css                    # Tailwind base styles
├── index.html                       # HTML shell + PWA meta
├── vite.config.js
├── tailwind.config.js
├── postcss.config.js
├── package.json
├── .env.example
├── .gitignore
└── README.md
```

---

## 🗺️ Pages & Routes

| Page | Component | Description |
|------|-----------|-------------|
| `/` Home | `App.jsx → HomePage` | Landing with stats + module navigator |
| Auth | `AuthPage.jsx` | Login (role selector) + 3-step register |
| Browse | `CarBrowse.jsx` | Car grid with filters + Morocco map |
| Checkout | `Checkout.jsx` | 4-step booking + card/cash/bank payment |
| Notifications | `NotificationsPanel.jsx` | Alerts by type, mark read |
| Chat | `ChatNegotiate.jsx` | Messaging + inDrive negotiation |
| Agency Dashboard | `AgencyDashboard.jsx` | Fleet, calendar, requests, earnings |
| Admin Dashboard | `AdminDashboard.jsx` | Full platform management |
| Renter Profile | `RenterProfile.jsx` | Bookings, docs, settings |
| Agency Profile | `AgencyProfile.jsx` | Public profile + fleet + reviews |
| Reviews | `ReviewsSection.jsx` | Ratings system |
| Documents | `DocumentUpload.jsx` | KYC doc upload + verification |

---

## 🔌 API Modules (src/api/endpoints.js)

```js
import { auth, cars, bookings, negotiations, agencies,
         users, payments, messaging, reviews,
         notifications, adminApi } from './api/endpoints';

// Examples
await auth.login('email', 'password');
await cars.list({ city: 'Casablanca', cat: 'SUV', max_price: 500 });
await bookings.create({ car_id, start_date, end_date, payment_method }, token);
await negotiations.counter(id, 720, 'My best price', token);
await payments.createIntent(booking_id, 'card', token);
```

---

## 🧩 Shared Components (src/components/shared/index.jsx)

| Component | Props |
|-----------|-------|
| `<Badge variant="success|warning|danger|info|amber|gray">` | children |
| `<Button variant="primary|default|success|danger|ghost" size="sm|md|lg">` | onClick, fullWidth, disabled |
| `<Input label error required>` | all native input props |
| `<Select label error required>` | children, all native select props |
| `<Textarea label error rows>` | all native textarea props |
| `<Card onClick>` | children, className |
| `<Avatar initials size="sm|md|lg|xl">` | color, textColor |
| `<UploadZone label hint icon onFile>` | drag-drop file zone |
| `<StarRating value max onChange size>` | interactive or display |
| `<ProgressBar value max color height>` | animated bar |
| `<StepTracker steps current>` | numbered step progress |
| `<Modal open onClose title width>` | children |
| `<EmptyState icon title body action>` | centered empty screen |
| `<ToastContainer toasts>` | bottom-right toasts |

---

## 🪝 Hooks

```js
// Auth
const { user, token, login, logout, register, isLoggedIn } = useAuth();

// Bookings
const { create, list, confirm, cancel, loading, error } = useBooking(token);

// Negotiations
const { create, counter, accept, decline, loading } = useNegotiation(token);

// Toast
const { toasts, toast } = useToast();
// toast('Booking confirmed!', 'success');

// App context
const { page, setPage, toast, openModal, closeModal } = useApp();
```

---

## 🛠️ Utils (src/utils/helpers.js)

```js
import { daysBetween, formatMAD, calcTotal, initials,
         isValidPhone, isValidEmail, bookingStatusColor, ls } from './utils/helpers';

calcTotal({ pricePerDay: 380, days: 3, delivery: true });
// → { base: 1140, weekend: 0, delivery: 150, total: 1290 }

formatMAD(78000);  // → "78 000 MAD"
isValidPhone('+212661234567');  // → true
ls.get('cc_user');  // safe localStorage read
```

---

## 🌐 Environment Variables

```env
VITE_API_URL=https://api.khtaarcar.ma/v1
VITE_APP_NAME=KhtaarCar
VITE_STRIPE_PUBLIC_KEY=pk_test_xxx
```

---

## 📱 PWA

- `public/manifest.json` → installable on iOS & Android
- Add `vite-plugin-pwa` for service worker + offline support:
  ```bash
  npm i -D vite-plugin-pwa
  ```

---

## 🚢 GitHub Setup

```bash
git init
git add .
git commit -m "feat: initial KhtaarCar platform"
git remote add origin https://github.com/YOUR_USERNAME/khtaarcar.git
git push -u origin main
```

---

## 🗺️ Development Roadmap

- [ ] Connect real API (`VITE_API_URL`)
- [ ] Add React Router for proper URL routing
- [ ] Add service worker (PWA offline)
- [ ] Add i18n (Arabic / French / English)
- [ ] Add real payment gateway (CMI Morocco)
- [ ] Add Google Maps integration for map view
- [ ] Add real-time chat (Socket.io / Supabase)
- [ ] Write unit tests (Vitest + Testing Library)
