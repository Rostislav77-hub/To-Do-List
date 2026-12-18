# To-Do List

<div align="center">
  <img src="https://img.shields.io/badge/HTML5-161B22?style=flat-square&logo=html5&logoColor=E34F26" height="26" alt="HTML5" />
  <img src="https://img.shields.io/badge/CSS3-161B22?style=flat-square&logo=css3&logoColor=33A9DC" height="26" alt="CSS3" />
  <img src="https://img.shields.io/badge/JavaScript-161B22?style=flat-square&logo=javascript&logoColor=F7DF1E" height="26" alt="JavaScript" />
  <img src="https://img.shields.io/badge/Firebase-161B22?style=flat-square&logo=firebase&logoColor=FFCA28" height="26" alt="Firebase" />
  <img src="https://img.shields.io/badge/PWA-161B22?style=flat-square&logo=pwa&logoColor=8B5CF6" height="26" alt="PWA" />
</div>

<br>

A local-first task management Progressive Web App (PWA) built with Vanilla JavaScript and **Firebase** (Authentication & Cloud Firestore).

The application separates desktop and mobile UI layouts at the architecture level and supports offline persistence with real-time cloud synchronization.

**Live Demo:** [rostislav77-hub.github.io/To-Do-List](https://rostislav77-hub.github.io/To-Do-List/)

## Overview

Tasks and custom tags work immediately in local guest mode (`localStorage`) without requiring an account. Signing in via Email/Password or Google OAuth automatically migrates local data to Firestore in a single batch write and switches the app to real-time `onSnapshot` synchronization.

### Core Architecture

1. **Data Layer (`DataStore`)** — unified CRUD interface abstracting `localStorage` (guest mode) and Cloud Firestore (`users/{userId}/todos`, `users/{userId}/tags`).
2. **Device Detection (`DeviceManager`)** — separates desktop (`device-desktop`) and mobile (`device-mobile`) layouts automatically based on viewport width and pointer type.
3. **Layered Styles (`styles/`)** — shared tokens and components in `base.css`, with platform-specific layout and interaction rules isolated in `desktop.css` and `mobile.css`.
4. **Offline & PWA (`sw.js`, `firebase.js`)** — Firestore IndexedDB persistence (`enablePersistence`) combined with a Service Worker cache for static assets.

## Features & Modules

| Module | Implementation Details |
| :--- | :--- |
| **Authentication** | Firebase Auth (Email/Password, Google OAuth with popup/redirect fallback) and local guest mode with automatic cloud migration |
| **Real-Time Sync** | Cloud Firestore `onSnapshot` listeners for tasks and tags; per-user Security Rules (`request.auth.uid == userId`) |
| **Desktop Interface** | Collapsible Mini-Rail sidebar (`Ctrl + B`), profile popover menu, row-based settings, and wide task workspace |
| **Mobile Interface** | Bottom navigation bar with `safe-area` support, horizontal scrollable tag chips, and bottom-sheet modals |
| **Tags & Filtering** | Custom tags (name, color, icon), inline tag assignment on task cards, status filters (*Active / All / Done*), and progressive pagination |
| **Theming & PWA** | Dark, Light, and System themes via CSS custom properties; installable on desktop and mobile |

## Repository Structure

```text
.
├── icons/
│   ├── icon-192.png          # PWA icon (192x192)
│   └── icon-512.png          # PWA icon (512x512)
├── styles/
│   ├── base.css              # Theme variables, auth screen, modals, shared components
│   ├── desktop.css           # Desktop-only layout, collapsible sidebar, row settings
│   └── mobile.css            # Mobile-only layout, bottom navigation, touch controls
├── firebase.js               # Firebase initialization and offline persistence config
├── index.html                # Application markup and modal templates
├── manifest.json             # Web App Manifest
├── README.md
├── script.js                 # DeviceManager, DataStore, auth, realtime sync, UI logic
└── sw.js                     # Service Worker for static asset caching
```

## Tech Stack

- **Frontend:** HTML5, CSS3 (Custom Properties, Grid, Flexbox), Vanilla JavaScript (ES6+)
- **Backend:** Firebase Authentication, Cloud Firestore (NoSQL, offline persistence)
- **PWA & Hosting:** Service Worker API, Web App Manifest, GitHub Pages

## Local Development

The project has no build step and runs directly on any static server (e.g., VS Code Live Server):

1. Clone the repository and open the folder in your editor.
2. Start a local server on `localhost` (required by Firebase Auth for Google sign-in).
3. Note: `manifest.json` and `sw.js` use `/To-Do-List/` paths configured for GitHub Pages deployment.

---

<div align="center">
  <i>Made with ❤️ by Rostyslav</i>
</div>