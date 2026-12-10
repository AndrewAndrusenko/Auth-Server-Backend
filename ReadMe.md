# Central Authentication Service & Internal IdP (Backend Layer)

> **High-performance, stateless Central Authentication Service and Identity Provider (IdP)**. Built with Node.js, Express, and TypeScript, this subsystem serves as the secure backend core responsible for polymorphic account restoration, session persistence, role-based authorization, and high-concurrency token synchronization using a pure, reactive MongoDB driver configuration.

This service is engineered to interact seamlessly with the accompanying **Angular Frontend Layer** via an isolated, secure, and cookie-encapsulated authentication architecture.

---

## 🏗️ Core Backend Architectural Components

The backend architecture is structured around a non-blocking asynchronous bootstrap lifecycle, custom middleware pipelines, and a pure reactive repository layer:

### 1. Unified Asynchronous Lifecycle Bootstrap
To prevent race conditions, the system decouples framework configuration from network deployment. The application process explicitly delays `http.createServer(app).listen()` until the underlying database engine establishes its primary network sockets. 

### 2. Reactive MongoDB Singleton Engine (`mongoDBClient`)
The database layer extends native `MongoClient` to instantiate a permanent connection pool at runtime. Every internal method cleanly maps native asynchronous BSON transactions into **RxJS Observables** (`from()`).
*   **Built-in Resilience:** Utilizes native driver heartbeat operations (`serverSelectionTimeoutMS: 1000`, `retryWrites: true`) to manage automatic transparent background re-connections if the database server restarts.
*   **Memory Efficiency:** Evaluates item existence and unique constraints (e.g., `checkEmailUnique`) using high-performance `.countDocuments()` index scans rather than pulling full arrays into server RAM.

### 3. Cookie-Encapsulated JWT Engine (`HttpOnly + SameSite=Lax`)
To defend against Cross-Site Scripting (XSS) token theft, this service never exposes raw JSON Web Tokens in response body payloads. 
*   **Transport Layer:** Access and Refresh tokens are issued exclusively via browser-managed `Set-Cookie` headers containing `HttpOnly`, `Secure`, and `SameSite=Lax` parameters.
*   **CORS Pipeline:** The system enforces strict CORS policies declaring `Access-Control-Allow-Credentials: true` to natively support the frontend's transport-level interceptor.

### 4. Atomic Single-Use Token Lifecycles
Supports the morphing client-side components by enforcing absolute single-use integrity for sensitive flows:
*   **`resetPassword` / `confirmEmail`:** The exact millisecond a confirmation or overwrite operation succeeds, the engine triggers a native **`$unset`** transaction to completely erase the verification token (`passwordToken` / `token`) from the user document, neutralizing all link-replay or parameter-bypass vulnerabilities.

### 5. Production Infrastructure Safeguards
*   **`normalizePort` Optimization:** Defensive parameter validator guarding incoming environment ports against runtime failures. Converts numeric strings to pure integers while gracefully passing through Windows Named Pipes (`\\.\pipe\myapp`).
*   **Graceful Shutdown Routing:** Intercepts `SIGINT` and `SIGTERM` OS signals to intercept active request traffic, halt the HTTP ingress pipeline, and safely terminate the active MongoDB connection socket pool without data corruption.

---

## 🗺️ Core API Architecture & Endpoints

### Base URL Route
`/api/v1`

### 🔑 Authentication & Session Management

| Method | Endpoint | Description | Auth Requirement / Cookies | Expected Failures (400/401) |
| :--- | :--- | :--- | :--- | :--- |
| **POST** | `/auth/register` | Registers a new user account profile | None | `EMAIL_ALREADY_EXISTS` |
| **POST** | `/auth/login` | Authenticates identity and sets initial HttpOnly cookies | None | `INVALID_CREDENTIALS`, `EMAIL_UNCONFIRMED` |
| **GET** | `/users/refresh` | Evaluates background session and rotates cookies | Requires valid Refresh Cookie | `JWT_EXPIRED`, `AUTHENTICATION_FAILED` |
| **POST** | `/auth/logout` | Purges server-side session from MongoDB & clears client cookies | Requires active Access Cookie | `UNAUTHORIZED` |

### 🛠️ Polymorphic Account Recovery & Email Validation

| Method | Endpoint | Description | Payload Constraints | Expected Failures |
| :--- | :--- | :--- | :--- | :--- |
| **POST** | `/auth/reset-password/request` | Validates identity and issues single-use recovery token | `email` (Required) | `EMAIL_NOT_FOUND`, `RATE_LIMIT_EXCEEDED` |
| **POST** | `/auth/reset-password/verify` | Accepts verification link payload and overrides credentials | `id`, `token`, `newPassword` | `TOKEN_EXPIRED`, `INVALID_TOKEN` |
| **GET** | `/auth/confirm-email` | Validates inbound activation link containing unique user ID + Token | `id`, `token` (as query/path parameters) | `ACTIVATION_LINK_INVALID` |

---

## ⚙️ Environment Variables Configuration (`.env`)

Create a local `.env` file in your root workspace. The service strictly requires the following configurations to interface with the Angular application layout:

```env
# Infrastructure Configuration
SERVER_PORT=3000
NODE_ENV=development

# Direct Native MongoDB Connection String (No ORM)
MONGO_URI=mongodb://idp_admin:secure_password@localhost:27017/auth_idp_db

# Security Keys & Expirations
JWT_ACCESS_SECRET=your_ultra_secure_access_signing_key_string
JWT_REFRESH_SECRET=your_ultra_secure_refresh_signing_key_string
ACCESS_TOKEN_TTL=15m
REFRESH_TOKEN_TTL=7d

# CORS Policy Routing (Must match your Angular Local Server port)
ALLOWED_ORIGINS=http://localhost:4200
```

---

## 🚀 Getting Started

### Prerequisites
Ensure you have the following runtimes and infrastructure tools configured:
*   **Runtime Engine:** Node.js v18+ (LTS) or v20+
*   **Database Container:** MongoDB v6.0+

### 1. Installation
```bash
git clone https://github.com
cd Auth-Server-Backend
npm install
```

### 2. Styling & Formatting Codebase
The project utilizes **Prettier** to enforce consistent style rules, layout spacing, and type-safe structural alignments across all `.ts` files:
```bash
npm run format
```

### 3. Compile TypeScript
```bash
# Compiles the TypeScript codebase into executable JavaScript inside the /dist directory
npm run build
```

### 4. Start Development Engine
```bash
# Launches the Express server with file watching and hot-reload enabled
npm run start:dev
```
The central auth architecture will now begin listening for browser context traffic at `http://localhost:3000/api/v1`.

---

## 👥 Related Repositories
*   📦 [Frontend Layer: Authentication & User Management (Angular)](https://github.com)
