import { initializeApp, getApps, getApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyB93V-pSucK0kjwcLrtjFrttGc8sHLTQmU",
  authDomain: "smartfridge-ai-2fecd.firebaseapp.com",
  projectId: "smartfridge-ai-2fecd",
  storageBucket: "smartfridge-ai-2fecd.firebasestorage.app",
  messagingSenderId: "717743355000",
  appId: "1:717743355000:web:3f475dfef829684ddbe98d"
};

// Initialize Firebase
const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();
const db = getFirestore(app);

export { app, db };