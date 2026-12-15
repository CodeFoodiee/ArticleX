<div align="center">

<img src="docs/assets/olive-banner.svg" width="100%" alt="ArticleX v2.0 — The Olive Edition: Read, Write, Share Ideas" />

# ArticleX — The Olive Edition

**A modern editorial platform for curious readers and thoughtful writers.**

![Version](https://img.shields.io/badge/version-2.0-53572F?style=flat-square)
![Status](https://img.shields.io/badge/status-release%20preparation-C5A46D?style=flat-square)
![JavaScript](https://img.shields.io/badge/JavaScript-ES6%2B-53572F?style=flat-square&logo=javascript&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-serverless-C5A46D?style=flat-square&logo=firebase&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-22-53572F?style=flat-square&logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-4.x-292C1C?style=flat-square&logo=express&logoColor=white)

[Overview](#overview) · [Features](#features) · [Performance](#performance) · [Architecture](#architecture) · [Local setup](#local-setup) · [Roadmap](#roadmap)
[![Live Website](https://img.shields.io/badge/Live-Website-53572F?style=flat-square)](https://articlex-dfc18.web.app/)
</div>

---

## Overview

ArticleX brings reading and writing into one thoughtfully designed space. Discover stories, explore topics, compose articles and build an author profile — without the complexity of a heavyweight frontend framework.

Version 2.0, **The Olive Edition**, pairs sculpted olive surfaces, warm cream backgrounds and subtle champagne-gold detailing with a redesigned publishing workflow, responsive layouts and a hardened serverless API.

### A look inside

<div align="center">
<table>
  <tr>
    <td align="center"><strong>Desktop homepage</strong></td>
    <td align="center"><strong>Mobile homepage</strong></td>
  </tr>
  <tr>
    <td valign="top"><img src="docs/assets/desktop-home.webp" width="660" alt="Desktop ArticleX homepage with two sculpted Read Articles and Write and Publish cards" /></td>
    <td valign="top"><img src="docs/assets/mobile-home.webp" width="240" alt="Mobile ArticleX homepage with two cards side by side and a floating search button" /></td>
  </tr>
</table>
</div>

*Screenshots from the local v2.0 development build. Browser tooling and the emulator-only banner are cropped out.*

## Features

| Reading experience | Writing experience |
| :--- | :--- |
| Article discovery, search and topic filters | Markdown-based Writing Studio |
| Featured stories and sorting | Focus mode and live preview |
| Reading progress and article interactions | Local draft autosave and recovery |
| Likes, bookmarks, comments and replies | Cover images, inline images and tags |
| Light and dark themes | Publish, edit and delete your own stories |
| Floating mobile search menu | Author workspace and story statistics |

### Design system

| Colour | Hex | Role |
| :--- | :--- | :--- |
| Olive | `#53572F` | Primary actions and identity |
| Cream | `#E8D3BA` | Warm surfaces |
| Champagne | `#C5A46D` | Borders and accents |
| Ivory | `#FAF5EB` | Reading and writing surfaces |
| Deep olive | `#292C1C` | Contrast and depth |

Typography uses **DM Serif Display** and **DM Sans**, served locally in the optimised build. Styles are maintained in the external stylesheet, with responsive breakpoints for mobile and desktop.

## Performance

The v2.0 optimisation pass targets faster first paint, a stable layout and a smaller initial payload without removing the editorial design.

<div align="center">

![Mobile performance](https://img.shields.io/badge/mobile%20performance-98-2E7D32?style=for-the-badge)
![Desktop performance](https://img.shields.io/badge/desktop%20performance-100-2E7D32?style=for-the-badge)

</div>

| Lighthouse category | Mobile baseline | Mobile latest | Desktop baseline | Desktop latest |
| :--- | ---: | ---: | ---: | ---: |
| Performance | 83 | **98** | 98 | **100** |
| Accessibility | 93 | **100** | 90 | **100** |
| Best Practices | 96 | **100** | 96 | **100** |
| SEO | 82 | **100** | 82 | **100** |

**Benchmark notes:** Local homepage navigation audits, December 15, 2026 (IST). Performance scores of 98 mobile and 100 desktop are developer-reported after self-hosting fonts; the three other categories reached 100 in the preceding captured audits. The last available raw mobile Lighthouse JSON recorded 93 / 100 / 100 / 100. Results are lab measurements, can fluctuate and do not establish production or site-wide performance, accessibility or security.

Key optimisations:

- Deferred homepage scripts and removal of the initial Storage SDK load from the homepage.
- Self-hosted WOFF2 fonts with accompanying font licences.
- Reuse of article-list responses for homepage counts.
- Shorter hero entrance animation, accessible form controls, metadata and a valid `robots.txt`.

## Architecture

```mermaid
flowchart TD
    U[Reader or writer] --> H[Firebase Hosting / frontend]
    H --> A[Firebase Authentication]
    A -->|ID token| H
    H -->|HTTPS API requests| F[Cloud Functions v2]
    F --> E[Express API]
    E --> M[Token verification and ownership checks]
    M --> D[(Cloud Firestore)]
    H -->|Authenticated image uploads| S[Cloud Storage]
    H -->|Account-scoped drafts| L[(Browser localStorage)]
```

The frontend is built with HTML, CSS and vanilla JavaScript. Firebase Hosting serves static pages and rewrites `/api/**` to the `apiV2` Cloud Function. Express handles application requests, and the Firebase Admin SDK performs privileged database operations. Public image reads and owner-scoped uploads are controlled by Storage rules.

| Layer | Technology |
| :--- | :--- |
| UI | HTML5, CSS3, vanilla JavaScript |
| API | Node.js 22 target runtime, Express 4.x, Cloud Functions v2 |
| Authentication | Firebase Authentication |
| Persistence | Cloud Firestore and browser localStorage for drafts |
| Media | Cloud Storage for Firebase |
| Hosting | Firebase Hosting |
| Development | Firebase Emulator Suite, ESLint flat config, npm audit, Lighthouse |

### Repository structure

```text
ArticleX/
├── frontend/
│   ├── index.html                # Homepage and article discovery
│   ├── article.html              # Article reader
│   ├── write.html                # Writing Studio
│   ├── profile.html              # Author workspace
│   ├── login.html                # Sign in
│   ├── signup.html               # Account creation
│   ├── style.css                 # Shared design system
│   ├── script.js                 # Shared client logic
│   ├── home.js                   # Homepage logic
│   ├── home-theme.js             # Early theme initialisation
│   ├── studio.js                 # Editor and drafts
│   ├── firebase-config.example.js
│   ├── fonts/                    # Self-hosted fonts and licences
│   └── robots.txt
├── functions/
│   ├── controllers/
│   ├── middleware/
│   ├── routes/
│   ├── app.js                    # Express application
│   ├── index.js                  # Cloud Functions entry point
│   ├── eslint.config.js
│   ├── package.json
│   └── package-lock.json
├── docs/assets/                  # README artwork and screenshots
├── firebase.json                 # Hosting and deployed service configuration
├── firebase.local.json           # Local emulator config (create if absent)
├── firestore.rules
├── firestore.indexes.json
├── storage.rules
└── README.md
```

## Local setup

Use a recent Node.js 22 release to match the deployment runtime, npm, Git, Firebase CLI and a Java version supported by the installed Firebase Emulator Suite (Java 21 is recommended for modern releases). A separate real Firebase project is not required to run the isolated demo emulators. The v2.0 source must be present in the checkout.

### 1. Clone and install

```bash
git clone https://github.com/CodeFoodiee/ArticleX.git
cd ArticleX
npm --prefix functions ci
```

Install Firebase CLI if it is not already available:

```bash
npm install -g firebase-tools
```

### 2. Configure the frontend

Copy the example web configuration if the local file is missing:

```bash
cp -n frontend/firebase-config.example.js frontend/firebase-config.js
```

The local frontend selects the isolated `demo-articlex` configuration on loopback hosts. The example values are sufficient for this local mode; do not enter real account credentials into the emulator. A production build must instead use the actual Firebase web app configuration for its own project. Never place Admin SDK service-account keys or other server secrets in the frontend.

### 3. Prepare the emulator configuration

If `firebase.local.json` is not already present, generate it from the checked-out hosting configuration:

```bash
node <<'NODE'
const fs = require('node:fs');
const config = JSON.parse(fs.readFileSync('firebase.json', 'utf8'));
config.emulators = {
  auth: { host: '127.0.0.1', port: 9099 },
  functions: { host: '127.0.0.1', port: 5001 },
  firestore: { host: '127.0.0.1', port: 8080 },
  hosting: { host: '127.0.0.1', port: 5002 },
  storage: { host: '127.0.0.1', port: 9199 },
  ui: { enabled: true, host: '127.0.0.1', port: 4000 },
  singleProjectMode: true
};
fs.writeFileSync('firebase.local.json', JSON.stringify(config, null, 2) + '\n', { flag: 'wx' });
NODE
```

The exclusive write flag prevents overwriting an existing local configuration.

### 4. Start ArticleX

From the repository root:

```bash
firebase emulators:start --config firebase.local.json --project demo-articlex --only hosting,functions,auth,firestore,storage
```

| Service | Local address |
| :--- | :--- |
| ArticleX | [127.0.0.1:5002](http://127.0.0.1:5002/) |
| Writing Studio | [127.0.0.1:5002/write.html](http://127.0.0.1:5002/write.html) |
| Emulator dashboard | [127.0.0.1:4000](http://127.0.0.1:4000/) |
| Functions | `127.0.0.1:5001` |
| Authentication | `127.0.0.1:9099` |
| Firestore | `127.0.0.1:8080` |
| Storage | `127.0.0.1:9199` |

Create a test account before publishing. The emulator warning is expected during local development. To preserve local test data across restarts, use the Emulator Suite's `--export-on-exit` and `--import` options; avoid committing exported account data.

### 5. Verify the backend

From the repository root:

```bash
npm --prefix functions run lint
npm --prefix functions audit --omit=dev
npm --prefix functions audit
curl -fsS http://127.0.0.1:5002/api/health
```

The health endpoint requires running emulators. Use the browser to verify authentication, uploads, publishing, editing, bookmarks and comments after dependency changes.

## API reference

All routes below use the `/api` prefix. Protected routes require a valid Firebase ID token in `Authorization: Bearer <token>`.

| Method | Path | Access |
| :--- | :--- | :--- |
| GET | `/health` | Public |
| GET | `/articles` | Public |
| GET | `/articles/tags` | Public |
| GET | `/articles/:id` | Public |
| POST | `/articles` | Authenticated |
| PUT / DELETE | `/articles/:id` | Article owner |
| POST | `/articles/:id/like` | Authenticated |
| POST | `/articles/:id/bookmark` | Authenticated |
| POST | `/articles/:id/comments` | Authenticated |
| POST | `/articles/:id/comments/:commentId/replies` | Authenticated |
| GET / PUT / DELETE | `/auth/me` | Authenticated account |

## Security

The v2.0 security pass introduced backend token verification with revocation checks, ownership checks, restricted CORS, sanitised internal error responses, private API cache policies and a per-account write throttle. Direct client Firestore access is denied by the supplied rules; database operations go through the API. Storage rules restrict image MIME types and sizes and permit writes only under the authenticated user's path.

Both production-only and full npm audits reported **zero vulnerabilities** after the dependency upgrades during local development. This is a point-in-time result, not a guarantee of future security. The write throttle is per instance, not distributed, and MIME validation is not file-content verification. Production runtime compatibility, emulator security-rule coverage and final configuration still need verification before deployment.

## Roadmap

| Version / milestone | Status |
| :--- | :--- |
| v1.0 — Core reading, writing and publishing | Previous generation |
| v2.0 — The Olive Edition | Release preparation |
| Responsive design, Writing Studio and author workspace | Implemented in development |
| Dependency and Lighthouse optimisation | Local checks completed |
| Final Node.js 22 integration and security-rule tests | Pending verification |
| Production configuration and deployment | Pending |

## Maintainer

Developed by [CodeFoodiee](https://github.com/CodeFoodiee). Feedback and reproducible bug reports are welcome through [GitHub Issues](https://github.com/CodeFoodiee/ArticleX/issues).

See the repository for project licensing information. Locally hosted typefaces retain their respective SIL Open Font License notices.

---

<div align="center">

**ArticleX** · The Olive Edition<br/>
*Make a little space for the next idea.*

[Back to top](#articlex--the-olive-edition)

</div>
