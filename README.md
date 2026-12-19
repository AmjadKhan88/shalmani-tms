# shalmani-tms

Geo Shalmani Transport Management System — a full-stack web application for the
day-to-day finance and fleet operations of Geo Shalmani Carriage Company, Mianwali.

## Features

- Pending customer payments (receivables)
- Bank accounts and transactions
- Investments
- Driver and staff salary accounts
- Vehicle spare parts expenses
- Own vehicle yearly savings with monthly breakdown
- Diesel purchases, pump payments and outstanding balances
- Dashboard and reporting

## Tech stack

- **Backend:** Node.js, Express, MongoDB (Mongoose), JWT authentication, Zod validation
- **Frontend:** React 19, Vite, Tailwind CSS, Chart.js

## Project structure

```text
shalmani-tms/
├── backend/          # REST API (Express + MongoDB)
│   ├── scripts/      # Admin, seed and reconciliation scripts
│   ├── src/          # Application source
│   │   ├── config/   # Environment, database, mail and upload config
│   │   ├── middleware/
│   │   ├── modules/  # Feature modules (auth, salaries, banking, ...)
│   │   ├── routes/
│   │   ├── templates/
│   │   └── utils/
│   └── tests/        # Unit and API tests
└── frontend/         # React single-page dashboard
    ├── public/
    └── src/
        ├── components/
        ├── context/
        ├── lib/
        ├── pages/
        └── styles/
```

## Getting started

### Backend

```bash
cd backend
cp .env.example .env
npm install
npm run seed
npm run dev
```

The API runs on `http://localhost:5000` by default.

### Frontend

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

Vite serves the app on `http://localhost:5173` by default.

## Scripts

| Location | Command | Description |
| --- | --- | --- |
| backend | `npm run seed` | Load demo data |
| backend | `npm run create-admin` | Create an admin account |
| backend | `npm run reconcile` | Reconcile stored balances |
| backend | `npm test` | Run unit tests |
| backend | `npm run test:api` | Run API tests |
| frontend | `npm run build` | Create a production build |
