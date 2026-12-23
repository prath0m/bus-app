# School Bus Payment Tracker

A React Native (Expo) app for school bus owners to manage schools, students and bus-fee payments, with a parent app for fee status and live bus tracking.

## User Roles

| Role | How the account is created | What they see |
|------|---------------------------|---------------|
| **Owner** | On the server only: `cd backend && npm run create-owner -- --first Ramesh --last Patil --email owner@example.com --mobile 9876543210 --password secret123` (add `--role admin` for an admin; pass just `--email` to promote an existing account) | Full app: schools, students, payments, collection trend, plus the **Map** tab |
| **Parent** | Self sign-up in the app. Only allowed if the mobile number matches a student's contact number saved by the owner | Their children, this month's (or the next) fee, payment history, live bus location, home location |

Parents are linked to children by phone number (last 10 digits), so an owner only needs to save the parent's number on the student.

## Features

**Owner**
- **Home**: this month's collected / pending totals, a 6-month *billed vs collected* chart (tap a month for details), students needing attention, and pull to refresh.
- **Schools**: create, edit and delete schools (Morning, Afternoon, Evening or Full Day shifts). A school that still has students can't be deleted.
- **Students**: add new admissions or existing riders, import a parent's number from contacts, then search and filter by school on the Students tab. Edit everything later (name, number, school, fee, period, join date) or remove a student. Their payment history is kept.
- **Payments**:
  - Record full or **partial** payments with mode (Cash or Online), date and note.
  - **Undo** a payment recorded by mistake.
  - Bulk mark paid.
  - Search by name, school or number.
  - **Export** a month's report as CSV through the share sheet.
- **WhatsApp**: payment reminders from a template you edit in Settings (`{name}`, `{amount}`, `{month}`, `{year}`, `{dueDate}`, `{ownerName}`) and receipts after a payment.
- **Student profile**: call or remind with one tap, see paid-so-far and outstanding totals, set up a custom payment term, and view the full history.
- **Account**: edit your profile, change your password, and use an app lock (PIN or biometrics, with a cooldown after 5 wrong PINs and a "Forgot PIN?" option that signs you out).
- **Live bus tracking**: share the bus's GPS location from the Map tab and see every parent's pickup point.

**Parent**
- Fee status per child: paid, partly paid or due, the next bill when nothing is due this month, and outstanding totals.
- Payment history, live bus location with distance from home, home-location pin, and password change.

### How billing works

Each student gets one bill per billing period, starting from the month they joined. Bills are due on the 5th.

| Payment period | Bills | Amount per bill |
|----------------|-------|-----------------|
| Monthly | every month | yearly fee ÷ 12 |
| Quarterly | every 3 months | yearly fee ÷ 4 |
| Half Yearly | every 6 months | yearly fee ÷ 2 |
| Yearly | once a year | yearly fee |
| Custom | only the months of the payment term you set | term total split across its months |

Changing a student's fee, period or join date recalculates their **unpaid** bills from the current month on. Recorded payments are never touched.

> **Upgrading from an older version?** Earlier versions billed Quarterly, Half Yearly and Yearly students their full period fee *every month*. Run the ledger repair once (see [backend/README.md](backend/README.md#repairing-old-bills)) to clear those extra unpaid bills.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React Native 0.86 (Expo SDK 57), React 19, TypeScript |
| Maps | react-native-maps, expo-location |
| Backend | Node.js 18+, Express 4 |
| Database | MongoDB (Mongoose 7) |
| Auth | JWT (jsonwebtoken), bcrypt |
| Tests | Node test runner, supertest, mongodb-memory-server |

## Project Structure

```
├── App.tsx                   # Root component, navigation and session handling
├── src/
│   ├── screens/              # Login, SignUp, Home, Create, Payment, History, Routes,
│   │                         # StudentDetail, Profile, Settings, Lock, Map, Parent*
│   ├── components/           # Sheets (record payment, edit student, payment term,
│   │   │                     # change password), CollectionTrendCard, BottomNavigation
│   │   └── ui/               # Sheet, FormControls, PaymentRow, Animated, …
│   ├── hooks/                # usePaymentActions (record / remind / receipt / undo)
│   ├── services/api.ts       # API client and shared types
│   └── utils/                # theme, format, phone, validation, payments, whatsapp, …
└── backend/
    ├── server.js             # Connects to MongoDB and starts the server
    ├── app.js                # Express app (middleware, routes, error handling)
    ├── config.js             # Environment configuration
    ├── middleware/           # auth (JWT, roles, ownership), rate limiting
    ├── models/               # User, School, Student, Payment, BusLocation
    ├── routes/               # auth, users, schools, students, payments, parent, location
    ├── utils/                # HTTP errors, phone and email normalization, serializers
    ├── scripts/              # createOwner, repairLedger
    └── test/                 # API tests (in-memory MongoDB)
```

## Getting Started

### 1. Install dependencies

```bash
npm install                   # app
npm --prefix backend install  # backend
```

### 2. Configure the backend

Create `backend/.env`:

```env
MONGODB_URI=mongodb://localhost:27017/school-bus-tracker
PORT=3001
JWT_SECRET=change-me-to-a-long-random-string
JWT_EXPIRES_IN=7d
# Optional
CORS_ORIGIN=*
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=20
```

`JWT_SECRET` is required when `NODE_ENV=production`; the server won't start without it.

### 3. Start the backend

```bash
cd backend
npm run dev      # auto-restart with nodemon
# or
npm start
```

The API runs at `http://localhost:3001/api` (health check: `/api/health`).

### 4. Start the app

```bash
npx expo start
```

Scan the QR code with **Expo Go**, or press `a` (Android emulator) / `i` (iOS simulator).

**Pointing the app at the API.** In development the app uses the IP address of the machine running Expo, on port 3001, so a phone on the same Wi-Fi reaches your local backend without any changes. To use a different server, create a `.env` file in the project root:

```env
# A hosted backend (use this for release builds)
EXPO_PUBLIC_API_URL=https://api.example.com/api
# Or only a different local port (must match PORT in backend/.env)
EXPO_PUBLIC_API_PORT=3001
```

Restart `npx expo start` after changing it.

### Maps & location notes

- **Expo Go** works out of the box for maps and location (no API key needed).
- **Standalone / development builds on Android** need a Google Maps API key (enable "Maps SDK for Android" in Google Cloud), added to the `plugins` in `app.json`:
  `["react-native-maps", { "androidGoogleMapsApiKey": "YOUR_KEY" }]`, then run `npx expo prebuild --clean`.
- Live sharing runs while the app is open on the owner's phone (foreground). If the app is closed or loses signal, parents see the bus as offline after 2 minutes.

## API

Every route except sign-up, login and health needs an `Authorization: Bearer <token>` header. Owner routes only ever read or change the logged-in owner's own data. The full endpoint list is in [backend/README.md](backend/README.md#api-endpoints).

## Scripts

### App (project root)

| Command | Description |
|---------|-------------|
| `npm start` | Start the Expo dev server |
| `npm run android` / `npm run ios` | Build and run a native app |
| `npm run typecheck` | Type-check the app (`tsc --noEmit`) |
| `npm run test:api` | Run the backend test suite |

### Backend (`backend/`)

| Command | Description |
|---------|-------------|
| `npm start` | Start the server |
| `npm run dev` | Start with nodemon (auto-reload) |
| `npm test` | API tests against a throwaway in-memory MongoDB (your real database is never touched) |
| `npm run create-owner -- --first … --last … --email … --mobile … --password …` | Create a bus owner account |
| `npm run repair-ledger` | Dry run of the old-bills cleanup; add `-- --apply` to change data |

## Security

- Passwords hashed with **bcrypt**; JWT sessions. The app signs out cleanly when a session expires.
- Every owner route is scoped to the logged-in owner. Parents can't reach owner routes, and owners can't see each other's data.
- Login and sign-up are rate limited per IP and email.
- Input validation with **express-validator**; consistent JSON errors.
- **Helmet** security headers, 100 KB body limit, configurable CORS.

## Deployment

1. Set `NODE_ENV=production` and a strong random `JWT_SECRET` in `backend/.env`.
2. Use MongoDB Atlas (or another managed MongoDB) for `MONGODB_URI`.
3. Set `CORS_ORIGIN` if a web client will call the API, and `TRUST_PROXY=true` when running behind a reverse proxy, so rate limiting sees real client IPs.
4. Run the backend with a process manager such as **PM2**, behind HTTPS.
5. Set `EXPO_PUBLIC_API_URL` to the production API and build the app with `eas build`.

## License

MIT
