<div align="center">
  <h1>LintWise Server</h1>
  <p><strong>AI-Powered Code Review API — NestJS Backend</strong></p>
  <p>RESTful API backend for the LintWise platform. Handles authentication, code analysis via Google Gemini, team collaboration, subscriptions, and more.</p>

  <p>
    <img src="https://img.shields.io/badge/NestJS-11-E0234E?logo=nestjs" alt="NestJS 11">
    <img src="https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript" alt="TypeScript 5">
    <img src="https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql" alt="PostgreSQL 16">
    <img src="https://img.shields.io/badge/Redis-7-DC382D?logo=redis" alt="Redis 7">
    <img src="https://img.shields.io/badge/Prisma-6-2D3748?logo=prisma" alt="Prisma 6">
    <img src="https://img.shields.io/badge/Gemini-AI-8E75B2?logo=googlegemini" alt="Gemini AI">
    <img src="https://img.shields.io/badge/Stripe-008CDD?logo=stripe" alt="Stripe">
    <img src="https://img.shields.io/badge/Jest-30-C21325?logo=jest" alt="Jest 30">
  </p>

  <p>
    <a href="#features">Features</a>&nbsp;&nbsp;•&nbsp;&nbsp;
    <a href="#architecture">Architecture</a>&nbsp;&nbsp;•&nbsp;&nbsp;
    <a href="#project-structure">Structure</a>&nbsp;&nbsp;•&nbsp;&nbsp;
    <a href="#setup">Setup</a>&nbsp;&nbsp;•&nbsp;&nbsp;
    <a href="#api-reference">API</a>&nbsp;&nbsp;•&nbsp;&nbsp;
    <a href="#testing">Testing</a>&nbsp;&nbsp;•&nbsp;&nbsp;
    <a href="#database">Database</a>&nbsp;&nbsp;•&nbsp;&nbsp;
    <a href="#deployment">Deployment</a>
  </p>
</div>

---

## Overview

LintWise Server is the backend API for the [LintWise](https://github.com/srniloy/lintwise) code review platform. Built with NestJS 11, it provides a modular, type-safe REST API backed by PostgreSQL and Redis. The core feature is AI-powered code analysis via Google's Gemini API, with support for 50+ programming languages.

**Frontend repository:** [github.com/srniloy/lintwise](https://github.com/srniloy/lintwise)

---

## Features

- **AI Code Analysis** — Submit code for analysis via Gemini API with a 3-model fallback chain and exponential backoff retry
- **JWT Authentication** — Access tokens (7d) + refresh tokens (30d) with Redis-backed revocation
- **Role-Based Access Control** — USER, PREMIUM, and ADMIN roles with guard-based enforcement
- **Email Notifications** — Verification, password reset, review completion, critical issues, team invites via Nodemailer
- **Rate Limiting** — Configurable rate limits with separate profiles for auth and general endpoints
- **Review Management** — Full CRUD with async background processing and status tracking
- **Code Snippets** — Save and version code snippets with history
- **Collections** — Organize reviews and snippets into shareable collections
- **Team Collaboration** — Teams, invites, role management, and threaded comments with @mentions
- **Webhooks** — Event-driven HTTP callbacks with automatic retry and delivery logging
- **Stripe Subscriptions** — Checkout, cancellation, re-subscription, and invoice history
- **Analytics** — Personal and team-wide statistics with caching
- **Admin Panel** — User management, platform stats, and system health monitoring
- **Export** — Review reports in JSON, Markdown, CSV, and PDF formats
- **API Documentation** — Interactive Swagger UI at `/api/docs`
- **Caching** — Redis-backed caching with configurable TTLs and graceful degradation

---

## Architecture

### Module Layout

```
                        ┌──────────────────────────────┐
                        │       API Gateway            │
                        │  (CORS, Helmet, Validation)  │
                        └──────────┬───────────────────┘
                                   │
                    ┌──────────────┼───────────────────┐
                    ▼              ▼                   ▼
            ┌───────────┐  ┌───────────┐  ┌──────────────────┐
            │ JWT Guard │  │Role Guard │  │  Rate Limiter    │
            └───────────┘  └───────────┘  └──────────────────┘
                    │              │                   │
                    ▼              ▼                   ▼
        ┌─────────────────────────────────────────────────────┐
        │                  Feature Modules                    │
        │  ┌──────┐ ┌──────┐ ┌──────┐ ┌──────┐ ┌──────────┐   │
        │  │ Auth │ │Users │ │Review│ │Snipp │ │Collection│   │
        │  └──────┘ └──────┘ └──────┘ └──────┘ └──────────┘   │
        │  ┌──────┐ ┌───────┐ ┌──────┐ ┌──────┐ ┌──────────┐  │
        │  │ Team │ │Comment│ │Notif │ │Webhk │ │Analytics │  │
        │  └──────┘ └───────┘ └──────┘ └──────┘ └──────────┘  │
        │  ┌──────────┐ ┌──────┐ ┌──────┐                     │
        │  │Subscript │ │Admin │ │Health│                     │
        │  └──────────┘ └──────┘ └──────┘                     │
        └─────────────────────────────────────────────────────┘
                                   │
        ┌──────────────────────────┼──────────────────────────┐
        ▼                          ▼                          ▼
   ┌──────────┐              ┌─────────┐              ┌──────────┐
   │PostgreSQL│              │  Redis  │              │  Gemini  │
   │ (Prisma) │              │ (Cache) │              │   API    │
   └──────────┘              └─────────┘              └──────────┘
```

### Code Review Pipeline

```
POST /api/v1/reviews
        │
        ▼
  Store review (status: PENDING)
        │
        ▼
  Return 201 + review ID
        │
        ▼ (background)
  ┌─────────────────┐
  │ Try gemini-2.0- │── success ──► Parse JSON response
  │ flash            │                 │
  └────────┬────────┘                 │
      fail │                          ▼
           ▼               Store issues, score, summary
  ┌─────────────────┐         Status → COMPLETED
  │ Try gemini-2.0- │              │
  │ pro             │              ▼
  └────────┬────────┘     Trigger notification
      fail │              Trigger webhooks (if configured)
           ▼
  ┌─────────────────┐
  │ Try gemini-1.5- │
  │ pro             │
  └────────┬────────┘
      fail │
           ▼
    Status → FAILED
```

### Gemini Fallback Chain

| Model | Priority | Retry Wait |
|-------|----------|------------|
| `gemini-2.0-flash` | 1st (primary) | — |
| `gemini-2.0-pro` | 2nd (fallback) | 1s |
| `gemini-1.5-pro` | 3rd (fallback) | 2s |

Each model call includes exponential backoff (up to 3 retries per model). If all models fail, the review is marked as `FAILED`.

---

## Project Structure

```
src/
├── main.ts                         Application bootstrap (NestFactory, Swagger, CORS, validation pipe)
├── app.module.ts                   Root module importing all feature modules
├── app.controller.ts               Health/info endpoint (GET /api/v1)
├── app.service.ts                  App info service
│
├── config/
│   ├── configuration.ts            Typed config factory (app, database, jwt, redis, gemini, mail, stripe)
│   └── env.validation.ts           Joi validation schema for required environment variables
│
├── prisma/
│   ├── prisma.module.ts            Global Prisma module
│   └── prisma.service.ts           PrismaClient wrapper (connect on init, disconnect on destroy)
│
├── cache/
│   ├── cache.module.ts             Redis cache module
│   └── cache.service.ts            Redis wrapper (TTLs: SESSION=7d, REVIEW=30d, QUERY=5m, TOKEN=7d)
│
├── mail/
│   ├── mail.module.ts              Global mail module
│   └── mail.service.ts             Nodemailer service (console in dev, SMTP in prod)
│
├── auth/
│   ├── auth.module.ts
│   ├── auth.controller.ts          register, login, logout, refresh, verify-email, forgot/reset-password
│   ├── auth.service.ts             bcrypt hashing, JWT generation, Redis token revocation, login lockout
│   └── dto/
│       ├── register.dto.ts
│       ├── login.dto.ts
│       ├── refresh-token.dto.ts
│       ├── forgot-password.dto.ts
│       └── reset-password.dto.ts
│
├── users/
│   ├── users.module.ts
│   ├── users.controller.ts         profile CRUD, change password, delete account
│   ├── users.service.ts
│   └── dto/
│       ├── update-profile.dto.ts
│       ├── change-password.dto.ts
│       └── delete-account.dto.ts
│
├── reviews/
│   ├── reviews.module.ts
│   ├── reviews.controller.ts       create, list, status, get, export, delete
│   ├── reviews.service.ts          background Gemini processing, status management, webhook dispatch
│   ├── export/
│   │   ├── export.service.ts       JSON / Markdown / CSV / PDF export
│   │   └── export.service.spec.ts
│   └── dto/
│       ├── create-review.dto.ts
│       └── review-filter.dto.ts
│
├── gemini/
│   ├── gemini.module.ts
│   ├── gemini.service.ts           Gemini API integration with fallback chain and retry
│   └── gemini.types.ts             AIReviewResult, AIIssue, AIIssueCategory, AIIssueSeverity
│
├── snippets/
│   ├── snippets.module.ts
│   ├── snippets.controller.ts      CRUD with versioning
│   └── snippets.service.ts
│
├── collections/
│   ├── collections.module.ts
│   ├── collections.controller.ts   CRUD + item management
│   └── collections.service.ts
│
├── teams/
│   ├── teams.module.ts
│   ├── teams.controller.ts         CRUD + invite/accept/reject
│   ├── teams.service.ts
│   └── dto/
│       ├── create-team.dto.ts
│       ├── invite-member.dto.ts
│       ├── update-member-role.dto.ts
│       └── transfer-ownership.dto.ts
│
├── comments/
│   ├── comments.module.ts
│   ├── comments.controller.ts      CRUD with replies
│   ├── comments.service.ts
│   └── dto/
│       ├── create-comment.dto.ts
│       └── update-comment.dto.ts
│
├── notifications/
│   ├── notifications.module.ts
│   ├── notifications.controller.ts list, mark read, preferences
│   ├── notifications.service.ts    creation + email dispatch
│   └── dto/
│       └── notification-preferences.dto.ts
│
├── webhooks/
│   ├── webhooks.module.ts
│   ├── webhooks.controller.ts      CRUD + delivery logs
│   ├── webhooks.service.ts         event dispatch with retry
│   └── dto/
│       ├── create-webhook.dto.ts
│       └── update-webhook.dto.ts
│
├── analytics/
│   ├── analytics.module.ts
│   ├── analytics.controller.ts     personal + team stats
│   ├── analytics.service.ts        cached analytics queries
│   └── dto/
│       └── analytics-query.dto.ts
│
├── subscription/
│   ├── subscription.module.ts
│   ├── subscription.controller.ts  checkout, cancel, resubscribe, invoices
│   ├── subscription.service.ts     Stripe integration + webhooks
│   └── dto/
│       ├── create-checkout.dto.ts
│       └── confirm-checkout.dto.ts
│
├── admin/
│   ├── admin.module.ts
│   ├── admin.controller.ts         users CRUD, stats, health, rate limits
│   ├── admin.service.ts
│   └── dto/
│       ├── list-users.dto.ts
│       └── update-role.dto.ts
│
├── health/
│   ├── health.module.ts
│   └── health.controller.ts        DB, Redis, Gemini config checks
│
└── common/
    ├── decorators/
    │   ├── public.decorator.ts         @Public() — skip JWT auth
    │   ├── current-user.decorator.ts   @CurrentUser() — extract JWT payload
    │   └── roles.decorator.ts          @Roles('ADMIN') — role-based access
    ├── guards/
    │   ├── jwt-auth.guard.ts           Global JWT guard (respects @Public())
    │   └── roles.guard.ts              Global roles guard
    ├── interceptors/
    │   ├── response.interceptor.ts     Wraps responses in { status, data } envelope
    │   └── logging.interceptor.ts      Request logging
    ├── filters/
    │   ├── http-exception.filter.ts    Catches HTTP exceptions
    │   └── prisma-exception.filter.ts  Catches Prisma errors
    └── dto/
        └── pagination.dto.ts           Shared pagination DTO

prisma/
├── schema.prisma                   Database schema (14 models, 5 enums)
├── seed.ts                         Dev seed data (admin, premium, user accounts)
└── migrations/
    ├── 20260411093124_init/        Initial schema migration
    └── 20260425000000_add_notification_preferences/

test/
├── jest-e2e.json                   E2E test configuration
├── jest-setup.ts                   Global test env setup
├── app.e2e-spec.ts
├── auth.e2e-spec.ts
├── reviews.e2e-spec.ts
├── snippets.e2e-spec.ts
├── collections.e2e-spec.ts
├── notifications.e2e-spec.ts
├── security.e2e-spec.ts
├── admin.e2e-spec.ts
├── analytics.e2e-spec.ts
├── webhooks.e2e-spec.ts
├── full-flow.e2e-spec.ts
└── health.e2e-spec.ts
```

---

## Tech Stack

| Layer | Technology |
|-------|------------|
| Framework | NestJS 11 |
| Language | TypeScript 5 |
| ORM | Prisma 6 |
| Database | PostgreSQL 16 |
| Cache | Redis 7 (via ioredis) |
| AI | Google Gemini API (`@google/genai`) |
| Auth | JWT (`@nestjs/jwt`), bcrypt |
| Validation | class-validator, class-transformer, Joi |
| Email | Nodemailer |
| Payments | Stripe |
| API Docs | Swagger / OpenAPI (`@nestjs/swagger`) |
| Security | Helmet |
| Rate Limiting | `@nestjs/throttler` |
| Testing | Jest 30, Supertest |
| Container | Docker, Docker Compose |

---

## Setup

### Prerequisites

- Node.js 20+
- PostgreSQL 16+
- Redis 7+
- Gemini API key ([get one](https://aistudio.google.com/apikey))
- Docker & Docker Compose (optional)

### Environment Variables

Copy `.env.example` to `.env` and fill in the values:

```bash
cp .env.example .env
```

| Variable | Required | Description |
|----------|----------|-------------|
| `NODE_ENV` | Yes | `development` or `production` |
| `PORT` | Yes | Server port (default: `3000`) |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `REDIS_URL` | Yes | Redis connection string |
| `JWT_SECRET` | Yes | Access token signing secret (min 32 chars) |
| `JWT_REFRESH_SECRET` | Yes | Refresh token signing secret (min 32 chars) |
| `JWT_ACCESS_EXPIRY` | No | Access token TTL (default: `7d`) |
| `JWT_REFRESH_EXPIRY` | No | Refresh token TTL (default: `30d`) |
| `GEMINI_API_KEY` | Yes | Google Gemini API key |
| `GEMINI_MODEL` | No | Primary model (default: `gemini-2.0-flash`) |
| `GEMINI_FALLBACK_MODEL` | No | Secondary model (default: `gemini-2.0-pro`) |
| `GEMINI_FALLBACK_MODEL_2` | No | Tertiary model (default: `gemini-1.5-pro`) |
| `MAIL_HOST` | Yes | SMTP host |
| `MAIL_PORT` | No | SMTP port (default: `587`) |
| `MAIL_USER` | Yes | SMTP username |
| `MAIL_PASS` | Yes | SMTP password |
| `MAIL_FROM` | Yes | From address for outgoing emails |
| `FRONTEND_URL` | Yes | Frontend URL (CORS + email links) |
| `STRIPE_SECRET_KEY` | Yes | Stripe secret key (for subscriptions) |
| `STRIPE_WEBHOOK_SECRET` | Yes | Stripe webhook signing secret |
| `THROTTLE_TTL` | No | Rate limit window (default: `900000`) |
| `THROTTLE_LIMIT` | No | Max requests per window (default: `100`) |
| `CORS_ORIGIN` | No | CORS origin override |

### Installation

```bash
# Install dependencies
npm install

# Generate Prisma client and run migrations
npx prisma generate
npx prisma migrate dev

# Seed development data (optional)
npx prisma db seed

# Start development server
npm run start:dev
```

The server starts at `http://localhost:3000`. Swagger docs at `http://localhost:3000/api/docs`.

### Docker

```bash
# Build the image
docker build -t lintwise-server .

# Run with PostgreSQL and Redis
docker-compose up
```

---

## API Reference

Base URL: `http://localhost:3000/api/v1`

All endpoints (except auth) require a JWT Bearer token in the `Authorization` header:

```
Authorization: Bearer <access_token>
```

### Response Envelope

All responses follow a consistent format:

```json
{
  "status": "success",
  "data": { ... },
  "message": "Optional message"
}
```

Error responses:

```json
{
  "status": "error",
  "message": "Error description",
  "errors": ["Field-level error details"]
}
```

### Authentication

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/auth/register` | No | Create account, sends verification email |
| POST | `/auth/login` | No | Login, returns `{ accessToken, refreshToken }` |
| POST | `/auth/logout` | Yes | Revoke tokens (adds to Redis blocklist) |
| POST | `/auth/refresh` | No | Refresh access token using refresh token |
| POST | `/auth/verify-email` | No | Verify email with token from email |
| POST | `/auth/resend-verification` | No | Resend verification email |
| POST | `/auth/forgot-password` | No | Send password reset email |
| POST | `/auth/reset-password` | No | Reset password with token |

### Users

| Method | Endpoint | Auth | Role |
|--------|----------|------|------|
| GET | `/users/profile` | Yes | Any |
| PUT | `/users/profile` | Yes | Any |
| PUT | `/users/change-password` | Yes | Any |
| DELETE | `/users/delete-account` | Yes | Any |

### Reviews

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/reviews` | Yes | Submit code (max 10,000 lines per request) |
| GET | `/reviews` | Yes | Paginated list (filters: status, language, date range, search) |
| GET | `/reviews/:id` | Yes | Get full review with issues |
| GET | `/reviews/:id/status` | Yes | Get processing status only |
| GET | `/reviews/:id/export` | Yes | Export (query: `format=json\|md\|csv\|pdf`) |
| DELETE | `/reviews/:id` | Yes | Delete review |

### Snippets

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/snippets` | Yes | List snippets |
| POST | `/snippets` | Yes | Create snippet |
| GET | `/snippets/:id` | Yes | Get snippet with version history |
| PUT | `/snippets/:id` | Yes | Update snippet (creates new version) |
| DELETE | `/snippets/:id` | Yes | Delete snippet |

### Collections

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/collections` | Yes | List collections |
| POST | `/collections` | Yes | Create collection |
| GET | `/collections/:id` | Yes | Get collection with items |
| PUT | `/collections/:id` | Yes | Update collection |
| DELETE | `/collections/:id` | Yes | Delete collection |
| POST | `/collections/:id/items` | Yes | Add item (review or snippet) |
| DELETE | `/collections/:id/items/:itemId` | Yes | Remove item |

### Teams (Premium)

| Method | Endpoint | Auth | Role |
|--------|----------|------|------|
| POST | `/teams` | Yes | PREMIUM / ADMIN |
| GET | `/teams/current` | Yes | PREMIUM / ADMIN |
| PUT | `/teams/:id` | Yes | OWNER |
| DELETE | `/teams/:id` | Yes | OWNER |
| POST | `/teams/:id/invite` | Yes | OWNER |
| POST | `/teams/invites/accept` | Yes | Any |
| POST | `/teams/invites/reject` | Yes | Any |
| DELETE | `/teams/:id/members/:userId` | Yes | OWNER |
| PUT | `/teams/:id/transfer-ownership` | Yes | OWNER |

### Comments

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/comments/review/:reviewId` | Yes | List threaded comments for a review |
| POST | `/comments` | Yes | Create comment (optional `parentId` for replies) |
| PUT | `/comments/:id` | Yes | Update own comment |
| DELETE | `/comments/:id` | Yes | Delete own comment |

### Notifications

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/notifications` | Yes | List notifications (most recent first) |
| PUT | `/notifications/:id/read` | Yes | Mark single as read |
| PUT | `/notifications/read-all` | Yes | Mark all as read |
| GET | `/notifications/preferences` | Yes | Get notification preferences |
| PUT | `/notifications/preferences` | Yes | Update notification preferences |

### Webhooks (Premium)

| Method | Endpoint | Auth | Role |
|--------|----------|------|------|
| GET | `/webhooks` | Yes | PREMIUM / ADMIN |
| POST | `/webhooks` | Yes | PREMIUM / ADMIN |
| PUT | `/webhooks/:id` | Yes | PREMIUM / ADMIN |
| DELETE | `/webhooks/:id` | Yes | PREMIUM / ADMIN |
| GET | `/webhooks/:id/deliveries` | Yes | PREMIUM / ADMIN |

**Supported events:** `review.completed`, `review.failed`, `issue.critical`, `team.invite`

### Analytics

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/analytics/personal` | Yes | Personal stats (reviews, issues by category, score trend, languages) |
| GET | `/analytics/team` | Yes | Team stats (PREMIUM / ADMIN only) |

### Admin (ADMIN only)

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/admin/users` | List all users (paginated, searchable) |
| PUT | `/admin/users/:id/role` | Change user role |
| DELETE | `/admin/users/:id` | Delete user |
| GET | `/admin/stats` | Platform-wide statistics |
| GET | `/admin/health` | System health (DB, Redis, Gemini config) |
| GET | `/admin/rate-limits` | Rate limit usage per user tier |

### Subscription

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/subscription/create-checkout` | Yes | Create Stripe checkout session |
| POST | `/subscription/confirm` | Yes | Confirm subscription after checkout |
| POST | `/subscription/cancel` | Yes | Cancel active subscription |
| POST | `/subscription/resubscribe` | Yes | Re-activate cancelled subscription |
| GET | `/subscription/invoices` | Yes | List invoice history |

### Health

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/health` | No | System health (DB connectivity, Redis ping, Gemini config presence) |

---

## Database

### Schema Overview

The database contains 14 models managed by Prisma ORM:

| Model | Key Fields | Relationships |
|-------|------------|---------------|
| `User` | id, email, password, role, isVerified, failedLoginAttempts, lockedUntil, stripeCustomerId, subscriptionStatus | → Review, CodeSnippet, Collection, Team (owner), TeamMember, Comment, Notification, Webhook |
| `Review` | id, userId, title, language, code, status, overallScore, summary | → User, Issue, Comment, CollectionItem |
| `Issue` | id, reviewId, category, severity, title, description, suggestion, lineStart, lineEnd, fileName | → Review |
| `CodeSnippet` | id, userId, title, language, code | → User, SnippetVersion, CollectionItem |
| `SnippetVersion` | id, snippetId, code, version | → CodeSnippet |
| `Collection` | id, userId, name, description, isPublic, shareToken | → User, CollectionItem |
| `CollectionItem` | id, collectionId, reviewId?, snippetId? | → Collection, Review, CodeSnippet |
| `Team` | id, name, ownerId | → User (owner), TeamMember, TeamInvite |
| `TeamMember` | id, teamId, userId, role | → Team, User |
| `TeamInvite` | id, teamId, email, token, expiresAt | → Team |
| `Comment` | id, reviewId, userId, content, parentId | → Review, User, Comment (self) |
| `Notification` | id, userId, type, title, message, data, isRead | → User |
| `Webhook` | id, userId, url, events, secret, isActive | → User, WebhookDelivery |
| `WebhookDelivery` | id, webhookId, event, payload, statusCode, attempts | → Webhook |

### Enums

| Enum | Values |
|------|--------|
| `Role` | `USER`, `PREMIUM`, `ADMIN` |
| `ReviewStatus` | `PENDING`, `PROCESSING`, `COMPLETED`, `FAILED` |
| `IssueCategory` | `SECURITY`, `PERFORMANCE`, `QUALITY`, `STYLE`, `DOCUMENTATION`, `TESTING`, `DEPENDENCIES` |
| `IssueSeverity` | `CRITICAL`, `HIGH`, `MEDIUM`, `LOW` |
| `TeamRole` | `OWNER`, `MEMBER` |
| `NotificationType` | `REVIEW_COMPLETED`, `REVIEW_FAILED`, `CRITICAL_ISSUE`, `MENTION`, `COMMENT_REPLY`, `TEAM_INVITE` |
| `WebhookEvent` | `review.completed`, `review.failed`, `issue.critical`, `team.invite` |

### Commands

```bash
# Create a new migration after schema changes
npx prisma migrate dev --name <description>

# Apply migrations in production
npx prisma migrate deploy

# Generate Prisma client
npx prisma generate

# Open database UI
npx prisma studio

# Seed development data
npx prisma db seed
```

---

## Caching Strategy

| Cache Key | TTL | Description |
|-----------|-----|-------------|
| Session tokens | 7d | Token revocation blocklist |
| Review results | 30d | Cached review data for repeat access |
| GET query results | 5m | Generic query cache (analytics, listings) |
| Auth tokens | 7d | JWT refresh token cache |

All caching is implemented with graceful degradation — Redis outages will not break core functionality. Cache misses fall through to database queries.

---

## Security

| Measure | Implementation |
|---------|---------------|
| Password hashing | bcrypt with 12 salt rounds |
| JWT authentication | Access token (7d) + refresh token (30d) |
| Token revocation | Redis blocklist on logout |
| Account lockout | 5 failed attempts → 15 min lock |
| Rate limiting | 100 req / 15 min (general), 10 req / 15 min (auth) |
| Security headers | Helmet middleware |
| Input validation | class-validator DTOs + Joi env schema |
| CORS | Restricted to configured frontend origin |
| Role enforcement | `@Roles()` decorator + RolesGuard |

---

## Testing

```bash
# Run all unit tests
npm run test

# Run E2E tests
npm run test:e2e

# Run with coverage (target: 80%)
npm run test:cov

# Run specific test file
npx jest src/reviews/export/export.service.spec.ts

# Watch mode
npm run test -- --watch
```

### Test Structure

- **Unit tests** (`*.spec.ts`) — Co-located with source files
- **E2E tests** (`*.e2e-spec.ts`) — Located in `test/` directory, use Supertest against the running app
- **Coverage targets:** Statements: 80%, Branches: 80%, Functions: 80%, Lines: 80%

---

## Rate Limiting

| Profile | Limit | Window |
|---------|-------|--------|
| General | 100 requests | 15 minutes |
| Auth endpoints | 10 requests | 15 minutes |

Rate limit headers returned in responses:

```
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 95
X-RateLimit-Reset: 1620000000
```

---

## Deployment

### AWS Infrastructure

The backend is deployed on AWS using the following services:

| Service | Purpose |
|---------|---------|
| **EC2** | Virtual machine running the NestJS API server (Amazon Linux 2) |
| **PM2** | Node.js process manager — auto-restart on crash, cluster mode, zero-downtime reload |
| **Nginx** | Reverse proxy (forwarding `/api` to Node.js), SSL/TLS termination, gzip compression, rate limiting at proxy level |
| **CodeBuild** | Automated build and test runner on every push |
| **CodePipeline** | CI/CD pipeline automating the build → test → deploy workflow |

### Deployment Architecture

```
                    ┌─────────────┐
                    │  Route 53   │
                    │   (DNS)     │
                    └──────┬──────┘
                           │
              ┌────────────┼────────────┐
              ▼                         ▼
       ┌──────────┐            ┌─────────────────────────┐
       │  S3      │            │      EC2 Instance        │
       │ (Static  │            │  ┌───────────────────┐   │
       │  Assets) │            │  │      Nginx         │   │
       │ (Front)  │            │  │  listen 443 ssl    │   │
       └──────────┘            │  │  proxy_pass :3000  │   │
              ▲                │  │  SSL termination   │   │
              │                │  └─────────┬─────────┘   │
       ┌──────┴──────┐         │  ┌─────────▼─────────┐   │
       │ CodeBuild + │         │  │       PM2          │   │
       │ CodePipeline│         │  │  cluster mode      │   │
       └─────────────┘         │  │  auto-restart      │   │
                               │  │  zero-downtime     │   │
                               │  └─────────┬─────────┘   │
                               │  ┌─────────▼─────────┐   │
                               │  │   Node.js (NestJS)  │   │
                               │  │   Port 3000         │   │
                               │  └───────────────────┘   │
                               └─────────────────────────┘
```

### Docker (Local Development)

```bash
docker build -t lintwise-server .
docker run -p 3000:3000 \
  -e DATABASE_URL=postgresql://... \
  -e REDIS_URL=redis://... \
  -e GEMINI_API_KEY=your_key \
  lintwise-server
```

### Production Checklist

- [ ] Set `NODE_ENV=production`
- [ ] Use strong, unique `JWT_SECRET` and `JWT_REFRESH_SECRET` (min 32 chars)
- [ ] Configure proper SMTP for email delivery
- [ ] Set up Stripe webhook endpoint
- [ ] Enable database connection pooling (pgBouncer recommended)
- [ ] Configure Redis persistence (AOF + RDB)
- [ ] Set up monitoring and alerting (CloudWatch)
- [ ] Run database migrations with `prisma migrate deploy`
- [ ] Configure Nginx SSL with AWS Certificate Manager
- [ ] Enable PM2 cluster mode for multi-core utilization
- [ ] Set up automated backups for EC2 (Amazon EBS snapshots)

---

## Lint & Format

```bash
npm run lint       # ESLint with automatic fixing
npm run format     # Prettier formatting
```

---

## License

UNLICENSED — All rights reserved.
