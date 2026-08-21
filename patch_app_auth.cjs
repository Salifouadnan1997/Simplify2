const fs = require('fs');
const file = 'src/App.tsx';
let content = fs.readFileSync(file, 'utf8');

const target = `  if (!currentUser) {
    if (showLandingPage) {
      return <LandingPage onStart={() => setShowLandingPage(false)} />;
    }
    return <AuthPage onLoginSuccess={(user) => setCurrentUser(user)} onBack={() => setShowLandingPage(true)} />;
  }`;

const repl = `  if (!currentUser && viewMode !== "flipbook") {
    if (showLandingPage) {
      return <LandingPage onStart={() => setShowLandingPage(false)} />;
    }
    return <AuthPage onLoginSuccess={(user) => setCurrentUser(user)} onBack={() => setShowLandingPage(true)} />;
  }`;

content = content.replace(target, repl);
fs.writeFileSync(file, content);
console.log("App.tsx auth patched.");
