# School Bus Payment Tracker: Backend

Express + MongoDB API for the School Bus Payment Tracker app.

## Setup

Requires Node.js 18+ and MongoDB (local or Atlas).

```bash
cd backend
npm install
```

Create `backend/.env`:

```env
MONGODB_URI=mongodb://localhost:27017/school-bus-tracker
PORT=3001
JWT_SECRET=change-me-to-a-long-random-string
JWT_EXPIRES_IN=7d

# Optional
NODE_ENV=development
CORS_ORIGIN=*                  # comma-separated origins, or * for any
RATE_LIMIT_WINDOW_MS=900000    # login / sign-up rate-limit window (15 min)
RATE_LIMIT_MAX_REQUESTS=20     # attempts per IP + email in that window
TRUST_PROXY=false              # true behind a reverse proxy (Nginx, Render, …)
```

In production (`NODE_ENV=production`) the server refuses to start without `JWT_SECRET`.

Start it:

```bash
npm run dev   # nodemon, restarts on changes
npm start     # plain node
```

The API listens on `http://localhost:3001/api` (all interfaces, so phones on the same Wi-Fi can reach it).

Create the first owner account (owners can't sign up in the app):

```bash
npm run create-owner -- --first Ramesh --last Patil --email owner@example.com --mobile 9876543210 --password secret123
```

Add `--role admin` to create an admin instead. An admin uses the owner app with its own schools and students, and can also list every user (`GET /api/users`). If the email already has an account, that account gets the role and keeps its password.

## Tests

```bash
npm test
```

The suite starts a throwaway in-memory MongoDB (`mongodb-memory-server`). It never connects to the database in `.env`. It covers authentication and rate limiting, owner and parent isolation, billing schedules for every payment period, partial payments and undo, the dashboard and trend totals, school and student edits, profile and password changes, parent sign-up, and the ledger repair script.

## Repairing old bills

Before this version, students on **Quarterly**, **Half Yearly** and **Yearly** plans were billed their full period fee every month. The billing code is fixed, but bills already created stay in the database until you clean them up:

```bash
npm run repair-ledger              # dry run: lists what would change, changes nothing
npm run repair-ledger -- --apply   # deletes the extra unpaid bills
```

It only deletes **unpaid** bills that fall outside a student's schedule. Off-schedule bills that already have a payment recorded are kept and listed so you can review them, and so are Custom-plan bills that look unusual. Run the dry run first, and back up the database before using `--apply`.

## How billing works

Bills are created on demand for each student, one per billing period, from the month they joined until the current month. They are due on the 5th.

| `paymentPeriod` | Bills | `amountDue` per bill |
|-----------------|-------|----------------------|
| Monthly | every month | `totalYearlyPayment / 12` |
| Quarterly | every 3 months | `totalYearlyPayment / 4` |
| Half Yearly | every 6 months | `totalYearlyPayment / 2` |
| Yearly | every 12 months | `totalYearlyPayment` |
| Custom | none automatically; created by `POST /api/payments/create-term` | term total split across its months |

When a student's period, fee or join date changes, their unpaid bills from the current month onward are rebuilt. Bills with a payment recorded are never changed.

## API endpoints

All responses are JSON: `{ "success": true, ... }`, or `{ "success": false, "message": "...", "details": [...] }` on errors.

Send `Authorization: Bearer <token>` on every route except sign-up, login and health. **Owner** routes need an owner (or admin) account and only read or change that owner's own schools, students and payments. Routes with `:userId` must use the logged-in owner's own id.

### Auth (`/api/auth`)

| Method | Path | Notes |
|--------|------|-------|
| POST | `/signup` | Parent sign-up: `firstName`, `lastName`, `email`, `mobileNumber`, `password`. The mobile number must match a student's contact number. Rate limited |
| POST | `/login` | `email`, `password` → `{ token, user }`. Rate limited |
| POST | `/verify` | Checks the token and returns the user |

### Users (`/api/users`)

| Method | Path | Notes |
|--------|------|-------|
| GET | `/profile` | Current user |
| PUT | `/profile` | `firstName`, `lastName`, `email`, `busRoute`; `mobileNumber` for owners only (a parent's number links them to their children) |
| PUT | `/password` | `currentPassword`, `newPassword` (6+ characters) |
| GET | `/` | All users (admin only) |

### Schools (`/api/schools`, owner)

| Method | Path | Notes |
|--------|------|-------|
| POST | `/create` | `schoolName`, `schoolAddress`, `timing`, `shift` (Morning, Afternoon, Evening, Full Day) |
| GET | `/` or `/user/:userId` | Schools with `studentCount` |
| GET | `/check/:userId` | `{ hasSchools, schoolCount }` |
| GET / PUT / DELETE | `/:schoolId` | DELETE answers 409 while the school still has students |

### Students (`/api/students`, owner)

| Method | Path | Notes |
|--------|------|-------|
| POST | `/create` | `name`, `schoolId`, `contactNumber`, `paymentMode` (Cash, Online), `paymentPeriod`, `totalYearlyPayment`, optional `dateOfJoining` (YYYY-MM-DD) |
| GET | `/` or `/user/:userId` | Active students, sorted by name |
| GET | `/school/:schoolId` | Students at one school |
| GET | `/check/:userId` | `{ hasStudents, studentCount }` |
| GET / PUT | `/:studentId` | PUT accepts any create field, including a new `schoolId` |
| DELETE | `/:studentId` | Removes the student from lists; payment history is kept |

### Payments (`/api/payments`, owner)

| Method | Path | Notes |
|--------|------|-------|
| GET | `/dashboard/:userId?year=&month=` | Every student's bill for a month, plus totals |
| GET | `/trend/:userId?months=6` | Billed vs collected for the last 1-12 months |
| GET | `/recent/:userId?limit=5` | Latest recorded payments (up to 20) |
| GET | `/student/:studentId` | One student's full history |
| PUT | `/:paymentId/mark-paid` | `amount` adds a (partial) payment; with no amount, the rest is paid off. Optional `paymentMode` (defaults to the student's), `paidDate`, `notes` |
| PUT | `/:paymentId/mark-unpaid` | Undo: clears the recorded payment |
| POST | `/bulk-mark-paid` | `paymentIds` (up to 60), optional `paymentMode`, `paidDate` |
| POST | `/create-term` | `studentId`, `startYear`, `startMonth`, `durationMonths` (1-36), `totalAmount` |
| PUT | `/:paymentId` | Edit `amountDue` or `notes` |

### Parent (`/api/parent`, parent)

| Method | Path | Notes |
|--------|------|-------|
| GET | `/children` | Children with this month's bill (or `nextPayment`), outstanding total and the parent's home location |
| GET | `/children/:studentId/payments` | One child's history |
| GET | `/bus-locations` | Live location of each bus carrying the parent's children |
| PUT | `/home-location` | `latitude`, `longitude`, optional `address` |

### Location (`/api/location`, owner)

| Method | Path | Notes |
|--------|------|-------|
| PUT | `/bus` | `latitude`, `longitude`, optional `heading`, `speed` |
| POST | `/bus/stop` | Stop sharing |
| GET | `/bus` | Last shared location |
| GET | `/homes` | Parents' home locations, and students still missing one |

### Health

`GET /api/health` → `{ "status": "OK", ... }`

## Examples

```bash
# Health check
curl http://localhost:3001/api/health

# Log in (the response contains a token)
curl -X POST http://localhost:3001/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"owner@example.com","password":"secret123"}'

# List your schools with that token
curl http://localhost:3001/api/schools -H "Authorization: Bearer <token>"
```

## Troubleshooting

- **`Port 3001 is already in use`**: another server (often an older copy of this one) is running. Stop it or set a different `PORT`. If you change the port, set `EXPO_PUBLIC_API_PORT` for the app as well.
- **App can't reach the API from a phone**: the phone and computer must be on the same Wi-Fi, and the firewall must allow port 3001. For a hosted backend set `EXPO_PUBLIC_API_URL` in the app's `.env`.
- **MongoDB connection errors**: check `MONGODB_URI`. For Atlas, allow your IP under Network Access.

## Structure

```
backend/
├── server.js          # connects to MongoDB, starts the server, graceful shutdown
├── app.js             # Express app: security headers, CORS, routes, JSON errors
├── config.js          # environment settings
├── middleware/        # auth.js (JWT, roles, ownership), rateLimit.js
├── models/            # User, School, Student, Payment, BusLocation
├── routes/            # auth, users, schools, students, payments, parent, location
├── utils/             # http errors, phone + email normalization, serializers
├── scripts/           # createOwner.js, repairLedger.js
└── test/              # API tests (in-memory MongoDB)
```
