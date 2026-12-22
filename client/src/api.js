export async function api(path, options = {}) {
  const response = await fetch('/api' + path, {
    ...options,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...options.headers },
    body: options.body == null ? undefined : JSON.stringify(options.body)
  });
  let data;
  try { data = await response.json(); } catch { throw new Error('Could not reach the API. Start the server and MongoDB.'); }
  if (!response.ok) throw new Error(data.message || 'Request failed');
  return data;
}
export const money = paise => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(paise / 100);
export const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
export async function googleToken() {
  const { initializeApp, getApps } = await import('firebase/app');
  const { getAuth, GoogleAuthProvider, signInWithPopup, signOut } = await import('firebase/auth');
  const config = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID
  };
  if (!config.apiKey || !config.projectId || !config.authDomain || !config.appId) throw new Error('Configure Firebase in client/.env first.');
  const auth = getAuth(getApps()[0] || initializeApp(config));
  const result = await signInWithPopup(auth, new GoogleAuthProvider());
  const token = await result.user.getIdToken();
  await signOut(auth);
  return token;
}
let checkoutPromise;
export function loadCheckout() {
  if (window.Razorpay) return Promise.resolve();
  if (!checkoutPromise) checkoutPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = resolve;
    script.onerror = () => { checkoutPromise = null; script.remove(); reject(new Error('Could not load Razorpay checkout')); };
    document.head.appendChild(script);
  });
  return checkoutPromise;
}
