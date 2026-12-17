# 📝 To-Do List App

<div align="center">
  <img src="https://img.shields.io/badge/html5-%23E34F26.svg?style=for-the-badge&logo=html5&logoColor=white" alt="HTML5" />
  <img src="https://img.shields.io/badge/css3-%231572B6.svg?style=for-the-badge&logo=css3&logoColor=white" alt="CSS3" />
  <img src="https://img.shields.io/badge/javascript-%23323330.svg?style=for-the-badge&logo=javascript&logoColor=%23F7DF1E" alt="JavaScript" />
  <img src="https://img.shields.io/badge/firebase-%23039BE5.svg?style=for-the-badge&logo=firebase&logoColor=white" alt="Firebase" />
  <img src="https://img.shields.io/badge/PWA-5A0FC8?style=for-the-badge&logo=pwa&logoColor=white" alt="PWA" />
</div>

<br>

A sleek, fast, and **Local-First** task management web application built with pure JavaScript (Vanilla JS) and **Google Firebase** for real-time cloud synchronization, offline persistence, and authentication.

## 🌐 Live Demo
👉 **[Open App (Live Demo)](https://rostislav77-hub.github.io/To-Do-List/)**

---

## 🚀 Key Features

| Feature | Description |
| :--- | :--- |
| 🔐 **Auth & Full Guest Mode** | Sign in with Email/Password or Google, or start immediately without an account. Guest tasks and tags are stored locally and automatically migrated to the cloud once you sign in. |
| ☁️ **Firebase Real-Time Sync** | Powered by Cloud Firestore with live `onSnapshot` updates across devices and built-in offline persistence — changes sync automatically when back online. |
| 🏷️ **Custom Tags System** | Create, edit, and delete personalized tags with custom names, emojis, and colors. Assign or change tags directly on task cards and filter lists by tag. |
| 🔍 **Filtering & Smart Pagination** | Switch instantly between *All*, *Active*, and *Completed* tasks with live counters. Long lists stay fast with progressive pagination (*Show 5 more* / *Show all*). |
| 🖥️ **Adaptive Layouts (Mobile & PC)** | Switch seamlessly between Mobile mode (bottom navigation bar) and Desktop mode (top-right floating navigation buttons). |
| 📱 **PWA (Installable App)** | Install directly to your Home screen (iOS/Android) or desktop. Includes Service Worker caching and platform-specific install/uninstall instructions. |
| 🎨 **Themes & Glassmorphism** | Dark, Light, and System themes with frosted glass styling and a floating quick-toggle button. |
| 🛡 **Secure Logout** | Double-click confirmation with a 3-second reset timer to prevent accidental logouts. |

---

## 🛠 Architecture & Technologies

| Frontend | Backend & Hosting |
| :--- | :--- |
| • **HTML5** (Semantic markup)<br>• **CSS3** (Flexbox, Grid, Custom Properties, Animations)<br>• **Vanilla JS** (ES6+, modular `DataStore` layer, LocalStorage)<br>• **PWA** (Service Worker, Web App Manifest) | • **Firebase Authentication** (Email/Password & Google OAuth)<br>• **Cloud Firestore** (NoSQL real-time database, offline cache, per-user Security Rules)<br>• **GitHub Pages** (Static hosting) |

---

## 📂 Project Structure

```text
todo-list-app/
├── icons/            # PWA app icons (192x192, 512x512)
├── index.html        # App markup and modals
├── style.css         # Themes, responsive layouts, and animations
├── firebase.js       # Firebase initialization and offline persistence
├── script.js         # Modular DataStore, UI rendering, tags, and auth logic
├── sw.js             # Service Worker for PWA caching
└── manifest.json     # Web App Manifest
```

---

## 💡 UX / UI Highlights

* **Animated Placeholders:** Dynamic typewriter-style task hints inside the input field.
* **Context Retention:** Switching between *Login* and *Register* preserves your typed email.
* **Smooth Animations:** Fluid slide-in task creation, collapsible delete transitions, and a clean loading screen.
* **No Cold Starts:** Runs 24/7 on Firebase Spark plan with zero sleep timers or external ping scripts.

---

<div align="center">
  <i>Made with ❤️ by Rostyslav</i>
</div>