/* ================= DATES ================= */
const DOW=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const pad=n=>String(n).padStart(2,'0');
const logical=(d=new Date())=>new Date(d.getTime()-5*3600e3);
const ymd=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
function isoWeek(d){const t=new Date(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate()));const dn=t.getUTCDay()||7;t.setUTCDate(t.getUTCDate()+4-dn);const y=t.getUTCFullYear();const w=Math.ceil(((t-Date.UTC(y,0,1))/864e5+1)/7);return `${y}-W${pad(w)}`}
const mins=d=>d.getHours()*60+d.getMinutes();
const parseT=s=>{const m=String(s||'').match(/^(\d{1,2}):(\d{2})/);return m?(+m[1])*60+(+m[2]):null};
const fmtM=m=>pad(Math.floor(m/60)%24)+':'+pad(m%60);
const addDays=(s,n)=>{const d=new Date(s+'T12:00');d.setDate(d.getDate()+n);return ymd(d)};
/* the app day (05:00 to 05:00) a moment belongs to */
const appDay=t=>ymd(logical(new Date(t)));
/* a date outside this year says which year it is */
const otherY=s=>String(s).slice(0,4)!==String(logical().getFullYear())?{year:'numeric'}:{};
/* the date above a page title: the app day, not the clock's */
const headDate=()=>new Date(DAYK+'T12:00').toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'});
const headDates=()=>document.querySelectorAll('.bover .eyebrow').forEach(e=>e.textContent=headDate());
const nice=s=>new Date(s+'T12:00').toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',...otherY(s)});


/* item names keep their stored text (habits link by name); dashes only change on screen */
function dn(s){return String(s==null?'':s).replace(/(\D)\s+[–—-]\s+(?=\D)/,'$1: ').replace(/(\D)\s+[–—-]\s+(?=\D)/g,'$1, ')}
