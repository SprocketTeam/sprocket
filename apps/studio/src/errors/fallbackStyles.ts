// Plain CSS so the fallback still renders when the app stylesheet or UI package fails to load.
export const FALLBACK_CSS = `
.sp-err-root{
  --f-bg:#fcfcfc;--f-fg:#0a0a0a;--f-muted:#f0f0f0;--f-mfg:#636363;--f-dest:#d8000e;
  --f-border:#e4e4e4;--f-input:#d4d4d4;--f-pri:#171717;--f-prifg:#fafafa;--f-pop:#fff;
}
@media (prefers-color-scheme:dark){
  html:not(.light):not(.dark) .sp-err-root{
    --f-bg:#0a0a0a;--f-fg:#fafafa;--f-muted:#1f1f1f;--f-mfg:#a1a1a1;--f-dest:#ff6467;
    --f-border:rgba(255,255,255,.1);--f-input:rgba(255,255,255,.15);--f-pri:#e5e5e5;--f-prifg:#171717;--f-pop:#181818;
  }
}
html.dark .sp-err-root{
  --f-bg:#0a0a0a;--f-fg:#fafafa;--f-muted:#1f1f1f;--f-mfg:#a1a1a1;--f-dest:#ff6467;
  --f-border:rgba(255,255,255,.1);--f-input:rgba(255,255,255,.15);--f-pri:#e5e5e5;--f-prifg:#171717;--f-pop:#181818;
}
.sp-err-root{
  --e-bg:var(--background,var(--f-bg));--e-fg:var(--fg,var(--f-fg));
  --e-muted:var(--muted,var(--f-muted));--e-mfg:var(--muted-fg,var(--f-mfg));
  --e-dest:var(--destructive,var(--f-dest));--e-border:var(--border,var(--f-border));
  --e-input:var(--input,var(--f-input));--e-pri:var(--primary,var(--f-pri));
  --e-prifg:var(--primary-fg,var(--f-prifg));--e-pop:var(--popover,var(--f-pop));
  --e-sans:var(--font-sans,"Public Sans Variable",ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif);
  --e-head:var(--font-heading,"Geist Variable",ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif);
  --e-mono:var(--mono,ui-monospace,"SF Mono",Menlo,Consolas,monospace);
  --e-soft:color-mix(in srgb,var(--e-muted) 40%,transparent);
  font-family:var(--e-sans);color:var(--e-fg);box-sizing:border-box;
}
.sp-err-root *,.sp-err-root *::before,.sp-err-root *::after{box-sizing:border-box}
.sp-err-root h1,.sp-err-root p{margin:0}
.sp-err-root svg{flex-shrink:0;pointer-events:none}
.sp-err-page{display:flex;min-height:100dvh;align-items:center;justify-content:center;padding:1.5rem;background:var(--e-bg);color:var(--e-fg)}
.sp-err-page-in{display:flex;width:100%;max-width:28rem;flex-direction:column;gap:1.25rem}
.sp-err-badge{display:flex;width:2.5rem;height:2.5rem;align-items:center;justify-content:center;border-radius:.625rem;background:var(--e-muted);color:var(--e-mfg);font-size:1.25rem}
.sp-err-copy{display:flex;flex-direction:column;gap:.375rem}
.sp-err-h1{font-family:var(--e-head);font-size:1.125rem;line-height:1.75rem;font-weight:500;letter-spacing:-.025em}
.sp-err-code{margin-left:.375rem;color:color-mix(in srgb,var(--e-mfg) 45%,transparent)}
.sp-err-p{font-size:.875rem;line-height:1.25rem;color:var(--e-mfg)}
.sp-err-stack{display:flex;flex-direction:column;align-items:flex-start;gap:1rem}
@media (min-width:40rem){.sp-err-stack{flex-direction:row;align-items:center;justify-content:space-between}}
.sp-err-actions{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem}
.sp-err-inline{display:flex;height:100%;min-width:0;align-items:center;gap:.375rem;padding:0 .5rem;font-size:.75rem;line-height:1rem}
.sp-err-inline>svg{color:var(--e-dest);font-size:.875rem}
.sp-err-inline-t{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-transform:capitalize}
.sp-err-rail{display:flex;width:100%;flex-direction:column;align-items:center;gap:.25rem;padding:.375rem 0}
.sp-err-dest{color:var(--e-dest)}
.sp-err-empty{display:flex;width:100%;min-width:0;flex:1;flex-direction:column;align-items:center;justify-content:center;gap:1rem;padding:1.5rem;text-align:center;text-wrap:balance;background:transparent}
.sp-err-panel{height:100%;overflow:auto}
.sp-err-head{display:flex;max-width:24rem;flex-direction:column;align-items:center;gap:.25rem}
.sp-err-media{display:flex;width:2rem;height:2rem;margin-bottom:.5rem;align-items:center;justify-content:center;border-radius:.5rem;background:var(--e-muted);color:var(--e-dest);font-size:1rem}
.sp-err-title{font-family:var(--e-head);font-size:.875rem;line-height:1.25rem;font-weight:500;letter-spacing:-.025em;text-transform:capitalize}
.sp-err-desc{font-size:.75rem;line-height:1.625;color:var(--e-mfg)}
.sp-err-content{display:flex;width:100%;max-width:36rem;min-width:0;flex-direction:column;align-items:center;gap:.5rem;font-size:.75rem;line-height:1.625}
.sp-err-center{justify-content:center}
.sp-err-btn{display:inline-flex;flex-shrink:0;align-items:center;justify-content:center;gap:.25rem;height:1.75rem;padding:0 .5rem;border:1px solid transparent;border-radius:.5rem;background:transparent;color:inherit;font:inherit;font-size:.75rem;line-height:1.625;font-weight:500;white-space:nowrap;cursor:pointer;user-select:none;outline:none;text-decoration:none;transition:background-color .15s,color .15s}
.sp-err-btn svg{font-size:.875rem}
.sp-err-btn.ic{padding-left:.375rem}
.sp-err-btn:active{transform:translateY(1px)}
.sp-err-btn:focus-visible{outline:2px solid color-mix(in srgb,var(--ring,#a3a3a3) 50%,transparent);outline-offset:1px}
.sp-err-btn:disabled{pointer-events:none;opacity:.5}
.sp-err-lg{height:2rem;padding:0 .625rem}
.sp-err-lg.ic{padding-left:.5rem}
.sp-err-lg svg{font-size:1rem}
.sp-err-sm{height:1.5rem}
.sp-err-sm svg{font-size:.75rem}
.sp-err-xs{height:1.25rem;padding:0 .5rem;border-radius:.25rem;font-size:.625rem}
.sp-err-xs svg{font-size:.625rem}
.sp-err-primary{background:var(--e-pri);color:var(--e-prifg)}
.sp-err-primary:hover{background:color-mix(in srgb,var(--e-pri) 80%,transparent)}
.sp-err-outline{border-color:var(--e-border);background:transparent}
.sp-err-outline:hover{background:color-mix(in srgb,var(--e-input) 50%,transparent)}
html.dark .sp-err-outline{background:color-mix(in srgb,var(--e-input) 30%,transparent)}
.sp-err-ghost:hover{background:var(--e-muted)}
.sp-err-btn.sp-err-link{height:auto;padding:0;border:0;border-radius:.25rem;color:var(--e-fg);text-underline-offset:4px}
.sp-err-link:hover{text-decoration:underline}
.sp-err-bold{font-weight:600}
.sp-err-btn.sp-err-icon{width:1.75rem;padding:0}
.sp-err-dialog{width:calc(100% - 2rem);max-width:32rem;max-height:calc(100% - 2rem);margin:auto;overflow:auto;padding:1rem;border:0;border-radius:.75rem;font-size:.875rem;text-align:left;background:var(--e-pop);color:var(--e-fg);box-shadow:0 0 0 1px var(--e-border),0 10px 30px rgba(0,0,0,.3)}
.sp-err-dialog[open]{display:flex;flex-direction:column;gap:1rem}
.sp-err-dialog::backdrop{background:rgba(0,0,0,.5)}
.sp-err-dialog .sp-err-title{font-size:1rem;line-height:1.5rem}
.sp-err-foot{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:.5rem}
.sp-err-rtitle{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:.75rem;font-weight:500}
.sp-err-pre{max-height:16rem;margin:0;overflow:auto;padding:.5rem;border:1px solid var(--e-border);border-radius:.375rem;background:var(--e-soft);font-family:var(--e-mono);font-size:11px;line-height:1rem;white-space:pre-wrap;color:var(--e-mfg)}
.sp-err-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
`;
