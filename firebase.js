// Конфигурация Google Firebase
const firebaseConfig = {
  apiKey: "AIzaSyDAqC0dfZ1K0MoG11HrzYgoLrArq7pYyTg",
  authDomain: "to-do-list-34967.firebaseapp.com",
  projectId: "to-do-list-34967",
  storageBucket: "to-do-list-34967.firebasestorage.app",
  messagingSenderId: "438762983998",
  appId: "1:438762983998:web:69b3ed578fd85dc27cf76f",
  measurementId: "G-E8PFV931CY"
};

// Инициализация Firebase
if (typeof firebase !== "undefined") {
  firebase.initializeApp(firebaseConfig);
  window.fbAuth = firebase.auth();
  window.fbDb = firebase.firestore();

  // Встроенный офлайн-кэш: задачи работают даже без сети и сами синхронизируются
  window.fbDb.enablePersistence({ synchronizeTabs: true }).catch((err) => {
    if (err.code !== "failed-precondition" && err.code !== "unimplemented") {
      console.warn("Offline persistence warning:", err.code);
    }
  });
}
