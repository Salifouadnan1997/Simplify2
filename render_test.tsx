import React from 'react';
import { renderToString } from 'react-dom/server';
import App from './src/App';
import LandingPage from './src/components/LandingPage';
import { AuthPage } from './src/components/AuthPage';

try {
  const html1 = renderToString(<LandingPage onStart={() => {}} />);
  console.log("LandingPage rendered successfully.");
  
  const html2 = renderToString(<AuthPage onLoginSuccess={() => {}} onBack={() => {}} />);
  console.log("AuthPage rendered successfully.");
  
  const html3 = renderToString(<App />);
  console.log("App rendered successfully.");
} catch (e) {
  console.error("RENDER ERROR:", e);
}
