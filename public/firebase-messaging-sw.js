
// This file needs to be in the public directory.

importScripts("https://www.gstatic.com/firebasejs/9.22.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/9.22.0/firebase-messaging-compat.js");

const firebaseConfig = {
  apiKey: "AIzaSyAOL8BHg4CV6r3CCRjAVuiyXXPkp7aOpq0",
  authDomain: "palmoticeva-portal.firebaseapp.com",
  projectId: "palmoticeva-portal",
  storageBucket: "palmoticeva-portal.firebasestorage.app",
  messagingSenderId: "103093476920",
  appId: "1:103093476920:web:26dc1dcc28a049b56d90cd",
  measurementId: "G-KQXYJHTF90"
};

firebase.initializeApp(firebaseConfig);

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  console.log(
    "[firebase-messaging-sw.js] Received background message ",
    payload
  );
  
  const notificationTitle = payload.notification.title;
  const notificationOptions = {
    body: payload.notification.body,
    icon: "/pwa/icon-192x192.png", 
  };

  self.registration.showNotification(notificationTitle, notificationOptions);
});
