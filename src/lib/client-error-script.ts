// Browser side of error monitoring, as an inline <script> in the root layout.
//
// Inline on purpose: every page loads it, including the customer storefront,
// whose first-load JS budget is tight (scripts/bundle-budget.mjs). As a React
// client component it cost ~0.6 kB of JS on every page; inline it adds no JS
// chunk at all. The CSP already allows inline scripts.
//
// It defines window.__woReportError(error, kind), used by the error
// boundaries, and listens for uncaught errors and rejections from our own
// scripts (extension and third-party noise is ignored). Reports go to our own
// /api/client-errors with sendBeacon, at most 5 per page load, deduplicated,
// pathname only (query strings can carry tokens).
//
// Keep it ES2017 and dependency-free. The parser on the other end is
// src/lib/client-error-report-parse.ts.

export const CLIENT_ERROR_SCRIPT = `(function(){
var sent={},n=0,o=location.origin;
function r(e,k){try{
var m=e instanceof Error?e.name+": "+e.message:String(e);
if(n>=5||sent[m])return;sent[m]=1;n++;
var b=new Blob([JSON.stringify({kind:k,message:m.slice(0,1000),stack:e&&e.stack?String(e.stack).slice(0,4000):null,digest:e&&e.digest||null,path:location.pathname})],{type:"application/json"});
if(!(navigator.sendBeacon&&navigator.sendBeacon("/api/client-errors",b)))fetch("/api/client-errors",{method:"POST",body:b,keepalive:true}).catch(function(){});
}catch(x){}}
function own(f,s){return f?f.indexOf(o)===0:!!(s&&String(s).indexOf(o)>=0)}
window.__woReportError=r;
addEventListener("error",function(ev){if(ev.error&&own(ev.filename,ev.error.stack))r(ev.error,"window")});
addEventListener("unhandledrejection",function(ev){var e=ev.reason;if(e instanceof Error&&own(null,e.stack))r(e,"unhandledrejection")});
})();`;
