// Only the exact errors browsers and Vite throw when a script file fails to download.
const LOAD_FAILURES = [
  /^Failed to fetch dynamically imported module/,
  /^error loading dynamically imported module/,
  /^Importing a module script failed/,
  /^Unable to preload CSS for /,
];

export function isLoadMessage(message: string) {
  return LOAD_FAILURES.some((re) => re.test(message));
}

export function isLoadFailure(error: unknown) {
  return error instanceof Error && isLoadMessage(error.message);
}

declare global {
  interface Window {
    __sprocketBooted?: boolean;
  }
}

export function markBooted() {
  window.__sprocketBooted = true;
  delete document.documentElement.dataset.boot;
}

// Runs before the bundle, since a failed bundle can't report its own failure. A failed download sets
// "failed"; an uncaught error from our own code before boot sets "crashed", since a broken module graph
// (like a missing export) stops React from ever showing ErrorFallback. It never reacts to slowness.
export const BOOT_SCRIPT = `(()=>{
const failures=[${LOAD_FAILURES.map(String).join(",")}];
const ours=u=>{try{return new URL(u,location.href).origin===location.origin}catch{return false}};
const isLoad=m=>{if(typeof m!=="string"||!failures.some(r=>r.test(m)))return false;const u=m.match(/https?:\\/\\/\\S+/);return !u||ours(u[0])};
const set=v=>{if(!window.__sprocketBooted)document.documentElement.dataset.boot=v};
const fail=()=>set("failed");
const crash=e=>{if(window.__sprocketBooted||document.documentElement.dataset.boot)return;set("crashed");${import.meta.env.DEV ? `const m=String(e.error??e.message);const show=()=>{for(const el of document.querySelectorAll("[data-boot-error]"))el.textContent=m};document.readyState==="loading"?addEventListener("DOMContentLoaded",show):show();` : ""}};
addEventListener("error",e=>{const t=e.target;if(t instanceof HTMLScriptElement){if(t.type==="module"&&t.src&&ours(t.src))fail()}else if(isLoad(e.error?.message??e.message))fail();else if(e.filename&&ours(e.filename)&&!String(e.message).includes("ResizeObserver loop"))crash(e)},true);
addEventListener("unhandledrejection",e=>{if(isLoad(e.reason?.message))fail()});
addEventListener("click",e=>{if(e.target instanceof Element&&e.target.closest("[data-boot-reload]"))location.reload()});
})()`;
