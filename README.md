# Engage

A South Africa-focused social platform for real conversations, crews, discovery, and personal finance.

[![Log in to Engage](https://img.shields.io/badge/Log_in_to_Engage-2563eb?style=for-the-badge&logo=googlechrome&logoColor=white)](https://engage-lac-one.vercel.app/)

**Live app:** https://engage-lac-one.vercel.app/
**Log in:** https://engage-lac-one.vercel.app/

## What is inside

- **Messages**: direct and group chat, presence, typing, attachments, reactions, replies and forwarding.
- **Dashboard**: a personalised home with Your Day, your Crews and the aux, Discover, Entertainment, Progress and Explore. Sections can be customised.
- **Crews**: a private home for your people with Plans, a shared Pot, a Reel of photos and notes, Chat, a Bucket List, Polls, Milestones, Traditions and monthly Recaps.
- **Pass the Aux**: the crew's daily ritual: one person, one song, one turn, with reactions, a weekly playlist and a monthly Soundtrack of Us.
- **Discover**: curated South African places, events, food, weekends, hidden gems, websites, businesses and learning resources. Save anything for later.
- **Engage Wallet**: monthly budgets, registered bills and subscriptions, with reminders before they are due. A personal planner, not a bank.
- **Profiles & Settings**: profile pages, privacy controls, blocking, account security and appearance.

## Stack

- React + Vite + TypeScript + Tailwind
- FastAPI + SQLAlchemy + PostgreSQL (Neon)
- Cloudflare R2 for attachments and avatars
- Vercel Functions for the API and static frontend
- Google Identity Services for Google sign-in

## Local development

Prerequisites: Node 22, Python 3.11+, PostgreSQL 16.

```bash
# backend
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -e '.[dev]'
cp .env.example .env
alembic upgrade head
uvicorn app.main:app --host 127.0.0.1 --port 8000

# frontend (new terminal)
cd src/messaging_frontend
npm install
npm start
```

Open http://localhost:3000.

## Deployment

The active deployment is on Vercel. See [DEPLOYMENT.md](DEPLOYMENT.md) for the project configuration, Neon database connection, Vercel environment variables, migrations, and the remaining Google OAuth/SMTP setup.

## Tests

```bash
cd backend && pytest
cd src/messaging_frontend && npm test
```
