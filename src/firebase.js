// ============================================================
// Firebase Configuration
// ============================================================
// SETUP INSTRUCTIONS:
//   1. Go to https://console.firebase.google.com/
//   2. Create a new project (or open an existing one)
//   3. Click the web icon (</>) to add a web app
//   4. Copy your firebaseConfig object below
//   5. Replace every "YOUR_..." placeholder with real values
//   6. Enable Authentication (Email/Password) in the console
//   7. Enable Firestore Database in the console
// ============================================================

import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { getAuth } from 'firebase/auth';

// Replace these placeholder values with your actual Firebase project config
const firebaseConfig = {
  apiKey: "AIzaSyCbdKzQWWDlIteFvntAgR_d9FQXqclfs0A",
  authDomain: "alumini-association-e9baf.firebaseapp.com",
  projectId: "alumini-association-e9baf",
  storageBucket: "alumini-association-e9baf.firebasestorage.app",
  messagingSenderId: "1081601908362",
  appId: "1:1081601908362:web:c6a97574414e893d565773",
  measurementId: "G-GJEMZEDX3R"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Firestore database instance
export const db = getFirestore(app);

// Firebase Authentication instance
export const auth = getAuth(app);

export default app;
