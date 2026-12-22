# Document Intelligence Platform

Milestone 1 implements the Document Core: a TypeScript document engine plus an Express API and a React + Tailwind demo app.

## Stack

- TypeScript / Node.js
- Express API
- React + Vite + Tailwind CSS
- pdf.js, Mammoth, Sharp, Tesseract.js

## What Milestone 1 does

1. Upload PDF, DOCX, or image files
2. Detect MIME type and validate size
3. Extract text and metadata
4. Detect scanned pages and run OCR when needed
5. Extract basic layout and tables
6. Normalize everything into one canonical document model
7. Return JSON with status, warnings, errors, and evidence references

## Quick start

1. Copy `apps/api/.env.example` to `apps/api/.env` and set `MONGO_URI` (or `DATABASE_URL`) to your MongoDB Atlas connection string.
2. Run:

```bash
npm run setup   # install and build packages
npm run dev     # start API + web together
```

- Web: http://localhost:5173
- API: http://localhost:3001/api/v1/health

## Commands

| Command | What it does |
|---|---|
| `npm run setup` | Install dependencies and build packages |
| `npm run dev` | Start API and web app with reload |
| `npm test` | Run engine, unit, and API tests |
| `npm run build` | Production build of everything |
| `npm start` | Run the built API |

## API

- `POST /api/v1/documents` multipart field `file`
- `GET /api/v1/documents`
- `GET /api/v1/documents/:id`
- `GET /api/v1/documents/:id/result`
- `DELETE /api/v1/documents/:id`

## Documentation

- [Technical guide](docs/technical-guide.md): architecture, processing flow, API, tests, logging, config
- [Decisions](docs/decisions.md): MongoDB Atlas, Express 5, npm workspaces
- [Business requirements & milestones](docs/brd.md)

## Packages

- `packages/shared-types` — shared TypeScript contracts for web, API, and engine
- `packages/document-engine` — modular pipeline (`parsers/`, `ocr/`, `layout/`, `evidence/`, `normalization/`)

Documents and their processing results are stored in MongoDB Atlas. Queues, AI, audit, and agents belong to later milestones.
# document-intelligence
