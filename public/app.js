// ═══════════════════════════════════════════════════════════════════════════════
//  AUTH
// ═══════════════════════════════════════════════════════════════════════════════
const AUTH = {
  USERS: { admin:'admin123' }, KEY:'ictmu_auth',
  expiryToday() { const d=new Date(); d.setHours(19,0,0,0); return d.getTime(); },
  login(u,p) {
    if (this.USERS[u]===p) { localStorage.setItem(this.KEY,JSON.stringify({username:u,expires:this.expiryToday()})); return true; }
    return false;
  },
  logout() { localStorage.removeItem(this.KEY); },
  isValid() {
    try { const s=JSON.parse(localStorage.getItem(this.KEY)||'null'); if(!s)return false; if(Date.now()>s.expires){this.logout();return false;} return true; } catch{return false;}
  },
  user() { try{return JSON.parse(localStorage.getItem(this.KEY)||'null')?.username||'';}catch{return '';} }
};

// ═══════════════════════════════════════════════════════════════════════════════
//  API
// ═══════════════════════════════════════════════════════════════════════════════
const API = {
  async req(method, path, body) {
    const res  = await fetch('/api'+path, { method, headers:{'Content-Type':'application/json'}, body:body?JSON.stringify(body):undefined });
    const json = await res.json();
    if (!json.ok) throw new Error(json.error||'API error');
    return json.data;
  },
  listTrips()              { return this.req('GET','/trips'); },
  getTrip(id)              { return this.req('GET',`/trips/${id}`); },
  createTrip(b)            { return this.req('POST','/trips',b); },
  updateTrip(id,b)         { return this.req('PUT',`/trips/${id}`,b); },
  deleteTrip(id)           { return this.req('DELETE',`/trips/${id}`); },
  createExpense(tid,b)     { return this.req('POST',`/trips/${tid}/expenses`,b); },
  updateExpense(tid,eid,b) { return this.req('PUT',`/trips/${tid}/expenses/${eid}`,b); },
  deleteExpense(tid,eid)   { return this.req('DELETE',`/trips/${tid}/expenses/${eid}`); },
  createSubItem(tid,eid,b)     { return this.req('POST',`/trips/${tid}/expenses/${eid}/subitems`,b); },
  updateSubItem(tid,eid,sid,b) { return this.req('PUT',`/trips/${tid}/expenses/${eid}/subitems/${sid}`,b); },
  deleteSubItem(tid,eid,sid)   { return this.req('DELETE',`/trips/${tid}/expenses/${eid}/subitems/${sid}`); }
};

// ═══════════════════════════════════════════════════════════════════════════════
//  UTILS
// ═══════════════════════════════════════════════════════════════════════════════
const esc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const fmt = n => '₱'+Math.abs(n).toLocaleString('en-PH',{minimumFractionDigits:2,maximumFractionDigits:2});
const fmtDate = d => { if(!d)return''; const [y,m,day]=d.split('-'); return `${day}/${m}/${y}`; };
const dateRange = (a,b) => { if(a&&b)return`${fmtDate(a)} – ${fmtDate(b)}`; return fmtDate(a||b)||'No dates set'; };
const COLORS   = ['#60a5fa','#a78bfa','#34d399','#fb923c','#f472b6','#facc15'];
const COLORBGS = ['rgba(96,165,250,.13)','rgba(167,139,250,.13)','rgba(52,211,153,.13)','rgba(251,146,60,.13)','rgba(244,114,182,.13)','rgba(250,204,21,.13)'];
const personColor = i => COLORS[i%COLORS.length];
const personBg    = i => COLORBGS[i%COLORBGS.length];
function showToast(msg,isErr=false) {
  const t=document.getElementById('toast');
  t.textContent=msg; t.className='toast '+(isErr?'toast-error':'toast-ok');
  t.classList.add('show'); setTimeout(()=>t.classList.remove('show'),2800);
}

// ═══════════════════════════════════════════════════════════════════════════════
//  STATE
// ═══════════════════════════════════════════════════════════════════════════════
let currentTrip=null, pendingMembers=[], pendingDeleteId=null;
let newTripOpen=false, searchQuery='', expSort='default';
// Sub-item modal state
let subModalExpId=null, subModalSid=null;

// ═══════════════════════════════════════════════════════════════════════════════
//  SPLIT-WITH HELPERS
// ═══════════════════════════════════════════════════════════════════════════════
/**
 * Parse splitWith string → array of member names
 * "ALL" or "MKS" → all trip members
 * "M&K", "K&S", "M&S" → resolve pairs from initials
 * Individual name → [name]
 */
function parseSplitWith(splitWith, members) {
  const sw = String(splitWith||'ALL').trim().toUpperCase();
  if (sw === 'ALL' || sw === 'MKS') return [...members];
  // Check if it looks like a combo of initials (e.g. M&K, K&S)
  if (sw.includes('&')) {
    const initials = sw.split('&').map(s=>s.trim());
    // Map each initial to the first member whose name starts with that letter
    return initials
      .map(init => members.find(m => m.toUpperCase().startsWith(init)))
      .filter(Boolean);
  }
  // Check if it's a member name directly (case-insensitive)
  const direct = members.find(m => m.toUpperCase() === sw);
  if (direct) return [direct];
  // Try matching by first letter
  const byLetter = members.find(m => m.toUpperCase().startsWith(sw));
  if (byLetter) return [byLetter];
  return [...members]; // fallback: all
}

/** Who owes what for a sub-item */
function subItemShareFor(member, subItem, members) {
  const split = parseSplitWith(subItem.splitWith, members);
  if (!split.includes(member)) return 0;
  return subItem.amount / split.length;
}

/** Format split label for display */
function splitLabel(splitWith, members) {
  const sw = String(splitWith||'ALL').trim().toUpperCase();
  if (sw === 'ALL') return 'All';
  return sw;
}

// ═══════════════════════════════════════════════════════════════════════════════
//  BOOT / LOGIN
// ═══════════════════════════════════════════════════════════════════════════════
function boot() { AUTH.isValid() ? showApp() : showLogin(); }
function showLogin() {
  document.getElementById('login-screen').style.display='flex';
  document.getElementById('app-screen').style.display='none';
  document.getElementById('login-user').value='';
  document.getElementById('login-pass').value='';
  document.getElementById('login-error').textContent='';
  setTimeout(()=>document.getElementById('login-user').focus(),50);
}
function showApp() {
  document.getElementById('login-screen').style.display='none';
  document.getElementById('app-screen').style.display='flex';
  document.getElementById('nav-user').textContent=AUTH.user();
  showView('home');
  const ms=AUTH.expiryToday()-Date.now();
  if(ms>0) setTimeout(()=>{if(!AUTH.isValid())showLogin();},ms);
}
function doLogin() {
  const u=document.getElementById('login-user').value.trim();
  const p=document.getElementById('login-pass').value;
  const err=document.getElementById('login-error');
  if(!u||!p){err.textContent='Please enter username and password.';return;}
  AUTH.login(u,p)?showApp():(err.textContent='Invalid username or password.');
}
function doLogout() { AUTH.logout(); showLogin(); }

// ═══════════════════════════════════════════════════════════════════════════════
//  VIEW ROUTING
// ═══════════════════════════════════════════════════════════════════════════════
function showView(name,id) {
  ['view-home','view-trip'].forEach(v=>{
    const el=document.getElementById(v);
    el.style.display='none'; el.classList.remove('fade-in');
  });
  const el=document.getElementById('view-'+name);
  el.style.display='block'; void el.offsetWidth; el.classList.add('fade-in');
  if(name==='home') renderHome();
  if(name==='trip'&&id) openTrip(id);
}

// ═══════════════════════════════════════════════════════════════════════════════
//  HOME
// ═══════════════════════════════════════════════════════════════════════════════
async function renderHome() {
  currentTrip=null;
  const grid=document.getElementById('trip-grid');
  grid.innerHTML='<div class="loading-msg">Loading trips…</div>';
  try {
    const trips=await API.listTrips();
    const q=searchQuery.toLowerCase().trim();
    const list=q?trips.filter(t=>t.title.toLowerCase().includes(q)||(t.member_names||'').toLowerCase().includes(q)):trips;
    if(!list.length){
      grid.innerHTML=`<div class="empty-state"><div class="empty-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" width="28" height="28"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg></div><div class="empty-title">${q?'No trips match':'No trips yet'}</div><div class="empty-sub">${q?'Try a different keyword.':'Create your first trip or import a template.'}</div></div>`;
      return;
    }
    grid.innerHTML=list.map(t=>`
      <div class="trip-card" onclick="showView('trip','${t.id}')">
        <div class="tc-accent"></div>
        <div class="tc-body">
          <div class="tc-title">${esc(t.title)}</div>
          <div class="tc-date">${dateRange(t.date_from,t.date_to)}</div>
          <div class="tc-members">${esc(t.member_names||'')||'No members'}</div>
          <div class="tc-divider"></div>
          <div class="tc-stats">
            <div class="tc-stat"><div class="tc-stat-label">Total</div><div class="tc-stat-value">${fmt(t.total||0)}</div></div>
            <div class="tc-stat"><div class="tc-stat-label">Expenses</div><div class="tc-stat-value">${t.expense_count||0}</div></div>
            <div class="tc-stat"><div class="tc-stat-label">Members</div><div class="tc-stat-value">${t.member_count||0}</div></div>
          </div>
        </div>
      </div>`).join('');
  } catch(e) { grid.innerHTML=`<div class="empty-state"><div class="empty-title">Error</div><div class="empty-sub">${esc(e.message)}</div></div>`; }
}

// ═══════════════════════════════════════════════════════════════════════════════
//  NEW TRIP
// ═══════════════════════════════════════════════════════════════════════════════
function toggleNewTrip() {
  newTripOpen=!newTripOpen;
  const panel=document.getElementById('new-trip-panel');
  const btn=document.getElementById('btn-new-trip');
  if(newTripOpen) {
    pendingMembers=[]; ['nt-title','nt-from','nt-to','nt-emp'].forEach(id=>document.getElementById(id).value='');
    renderNewTripChips(); panel.classList.add('open'); btn.textContent='✕ Cancel';
    setTimeout(()=>document.getElementById('nt-title').focus(),80);
  } else {
    panel.classList.remove('open');
    btn.innerHTML=`<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg> New Trip`;
  }
}
function addMember() {
  const inp=document.getElementById('nt-emp'), name=inp.value.trim();
  if(!name||pendingMembers.map(m=>m.toLowerCase()).includes(name.toLowerCase())) return inp.value='';
  pendingMembers.push(name); inp.value=''; renderNewTripChips();
}
function removeMember(name) { pendingMembers=pendingMembers.filter(m=>m!==name); renderNewTripChips(); }
function renderNewTripChips() {
  document.getElementById('nt-chips').innerHTML=pendingMembers.map((m,i)=>`
    <span class="chip"><span class="chip-dot" style="background:${personColor(i)}"></span>${esc(m)}
      <span class="chip-x" onclick="removeMember('${esc(m)}')"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></span>
    </span>`).join('');
}
async function saveNewTrip() {
  const title=document.getElementById('nt-title').value.trim();
  if(!title){showToast('Enter a trip title.',true);return;}
  if(!pendingMembers.length){showToast('Add at least one member.',true);return;}
  try {
    const trip=await API.createTrip({title,dateFrom:document.getElementById('nt-from').value,dateTo:document.getElementById('nt-to').value,members:[...pendingMembers]});
    toggleNewTrip(); showToast(`Trip "${trip.title}" created`); await openTrip(trip.id);
  } catch(e){showToast(e.message,true);}
}

// ═══════════════════════════════════════════════════════════════════════════════
//  IMPORT
// ═══════════════════════════════════════════════════════════════════════════════
function triggerImport() { document.getElementById('import-file-input').click(); }
function handleImport(e) {
  const file=e.target.files[0]; if(!file)return;
  const ext=file.name.split('.').pop().toLowerCase();
  const reader=new FileReader();
  if(ext==='xlsx'||ext==='xls') {
    reader.onload=async ev=>{
      try { await importXlsx(ev.target.result,file.name); e.target.value=''; }
      catch(err){showToast(err.message,true);e.target.value='';}
    };
    reader.readAsArrayBuffer(file);
  } else {
    reader.onload=async ev=>{
      try { await importMd(ev.target.result); e.target.value=''; }
      catch(err){showToast(err.message,true);e.target.value='';}
    };
    reader.readAsText(file);
  }
}

async function importXlsx(buf, filename) {
  const wb   = XLSX.read(buf,{type:'array'});
  const ws   = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(ws,{defval:'',header:1});
  if(!rows.length) throw new Error('Empty spreadsheet');

  // Find header row — look for 'price' or 'description' in first 5 rows
  let headerIdx=-1, headers=[];
  for(let i=0;i<Math.min(5,rows.length);i++){
    const h=rows[i].map(c=>String(c).toLowerCase().trim());
    if(h.includes('price')||h.includes('description')||h.includes('desc')){headerIdx=i;headers=h;break;}
  }
  if(headerIdx<0) throw new Error('Could not find header row (need "price","description","paid" columns)');

  // Column indices
  const ci = k => headers.findIndex(h=>h===k||h.includes(k));
  const priceCol  = ci('price')>=0?ci('price'):ci('amount');
  const descCol   = ci('description')>=0?ci('description'):ci('desc');
  const paidCol   = ci('paid by')>=0?ci('paid by'):ci('paid');
  const bdDescCol = ci('desc')>=0&&ci('desc')!==descCol?ci('desc'):headers.findIndex((h,i)=>i>descCol&&(h.includes('desc')||h.includes('item')));
  const namesCol  = ci('names')>=0?ci('names'):ci('name');
  const bdAmtCol  = ci('breakdown')>=0?ci('breakdown'):headers.findIndex((h,i)=>i>paidCol&&(h===''||h.includes('amount')||h.includes('breakdown')));
  const typeCol   = ci('type');

  // Parse data rows
  const dataRows = rows.slice(headerIdx+1);

  // Group by parent expense (price + description + paid columns)
  const parents=[], parentMap={};
  let currentParentKey=null;

  dataRows.forEach(row=>{
    const rawPrice = row[priceCol];
    const rawDesc  = row[descCol];
    const rawPaid  = row[paidCol];
    const rawType  = typeCol>=0?String(row[typeCol]||'').trim():'group';
    const bdAmt    = bdAmtCol>=0?parseFloat(row[bdAmtCol])||0:0;
    const bdDesc   = bdDescCol>=0?String(row[bdDescCol]||'').trim():'';
    const names    = namesCol>=0?String(row[namesCol]||'').trim():'ALL';

    const price = parseFloat(rawPrice);
    const hasParent = !isNaN(price)&&price!==0&&String(rawDesc||'').trim();

    if(hasParent&&Math.abs(price)>0) {
      const type = ['group','advance','transfer'].includes(rawType.toLowerCase())?rawType.toLowerCase():'group';
      const paidToCol = headers.findIndex((h,i)=>i>paidCol&&h.includes('paid to')||h==='to');
      const to = (type==='transfer'&&paidToCol>=0)?String(row[paidToCol]||'').trim():'';
      const parent = { desc:String(rawDesc).trim(), paidBy:String(rawPaid||'').trim(), type, price:Math.abs(price), to, subItems:[] };
      currentParentKey = parents.length;
      parents.push(parent);
    }

    // Sub-item row
    if(bdAmt>0&&bdDesc&&currentParentKey!==null) {
      parents[currentParentKey].subItems.push({ desc:bdDesc, amount:bdAmt, splitWith:names||'ALL' });
    }
  });

  if(!parents.length) throw new Error('No expenses found in spreadsheet.');

  // Extract members from all paidBy values
  const members=[...new Set(parents.filter(p=>p.paidBy).map(p=>p.paidBy))];

  const defaultTitle=filename.replace(/\.[^/.]+$/,'').replace(/[-_]/g,' ');
  const title=prompt('Enter a name for this trip:',defaultTitle)||defaultTitle;

  // Create trip
  const trip=await API.createTrip({title,dateFrom:'',dateTo:'',members});

  // Create each parent expense + its sub-items
  for(const p of parents) {
    if(!p.paidBy) continue;
    // For transfers, amount comes from price column; for group, 0 (sub-items hold amounts)
    const expAmount = p.type==='transfer' ? (p.price||0) : 0;
    const exp=await API.createExpense(trip.id,{type:p.type||'group',desc:p.desc,paidBy:p.paidBy,to:p.to||'',amount:expAmount});
    const expId=exp.expenses[exp.expenses.length-1].id;
    for(let i=0;i<p.subItems.length;i++){
      const s=p.subItems[i];
      await API.createSubItem(trip.id,expId,{desc:s.desc,amount:s.amount,splitWith:s.splitWith,position:i});
    }
  }

  showToast(`Imported "${title}"`);
  await openTrip(trip.id);
}

async function importMd(text) {
  const lines=text.split('\n').map(l=>l.trim());
  let title='',dateFrom='',dateTo=''; const members=[],expenses=[];
  for(const line of lines){
    if(line.startsWith('# Trip Title:')) title=line.replace('# Trip Title:','').trim();
    else if(line.startsWith('# ')) title=line.replace('# ','').trim();
    else if(/^Date From:/i.test(line)) dateFrom=line.replace(/Date From:/i,'').trim();
    else if(/^Date To:/i.test(line)) dateTo=line.replace(/Date To:/i,'').trim();
    else if(/^-\s+\S/.test(line)){const n=line.replace(/^-\s+/,'').trim();if(n&&!members.includes(n))members.push(n);}
    else if(line.startsWith('|')&&!line.includes('---')&&!line.toLowerCase().includes('description')){
      const cols=line.split('|').map(c=>c.trim()).filter(Boolean);
      if(cols.length>=3){const desc=cols[0],amount=parseFloat(cols[1].replace(/[₱,]/g,'')),paidBy=cols[2];
        if(desc&&!isNaN(amount)&&paidBy)expenses.push({type:'group',desc,amount,paidBy,to:'',subItems:[]});}
    }
  }
  if(!title) throw new Error('No trip title found.');
  if(!members.length) throw new Error('No members found.');
  const trip=await API.createTrip({title,dateFrom,dateTo,members});
  for(const e of expenses){
    const exp=await API.createExpense(trip.id,{type:e.type,desc:e.desc,paidBy:e.paidBy,to:''});
    const expId=exp.expenses[exp.expenses.length-1].id;
    // For simple MD import — one sub-item equal to total, split ALL
    await API.createSubItem(trip.id,expId,{desc:e.desc,amount:e.amount,splitWith:'ALL',position:0});
  }
  showToast(`Imported "${title}"`); await openTrip(trip.id);
}

function downloadTemplate() {
  const wb=XLSX.utils.book_new();
  const data=[
    ['price','description','paid','type','','breakdown','desc','NAMES'],
    [1017,'MCDO','MICHAEL','group','',89,'café drinks','M&K'],
    ['','','','','',99,'ice cream','SAM'],
    ['','','','','',829,'full meal','MKS'],
    [585,'KABINGAN','KEANU','group','',140,'papaitan rowell','MKS'],
    ['','','','','',165,'dinakdakan+mismo+rice','SAM'],
    ['','','','','',140,'sinampalukan','MICHAEL'],
    ['','','','','',140,'dinakdakan+mismo+rice','KEANU'],
    [876,'7 ELEVEN','SAM','group','',53,'gatorade','SAM'],
    ['','','','','',46,'gilete','MICHAEL'],
    ['','','','','',182,'nivea','KEANU'],
    ['','','','','',595,'others','MKS'],
    [238,'Thursday food','MICHAEL','group','',238,'food','MKS'],
    [500,'SAM to MICHAEL','SAM','transfer','MICHAEL','','',''],
  ];
  const ws=XLSX.utils.aoa_to_sheet(data);
  ws['!cols']=[{wch:8},{wch:20},{wch:10},{wch:10},{wch:10},{wch:12},{wch:24},{wch:10}];
  XLSX.utils.book_append_sheet(wb,ws,'Expenses');
  XLSX.writeFile(wb,'trip-template.xlsx');
}

// ═══════════════════════════════════════════════════════════════════════════════
//  TRIP DETAIL
// ═══════════════════════════════════════════════════════════════════════════════
async function openTrip(id) {
  document.getElementById('view-home').style.display='none';
  const vt=document.getElementById('view-trip');
  vt.style.display='block'; void vt.offsetWidth; vt.classList.add('fade-in');
  try { currentTrip=await API.getTrip(id); renderTripDetail(currentTrip); }
  catch(e){showToast(e.message,true);}
}

function renderTripDetail(trip) {
  expSort='default';
  const chips=(trip.members||[]).map(m=>`<span class="member-chip">${esc(m)}</span>`).join('');
  document.getElementById('trip-banner').innerHTML=`
    <div class="tb-left">
      <div class="tb-nav"><button class="btn btn-ghost-sm" onclick="showView('home')"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 18 9 12 15 6"/></svg> All Trips</button></div>
      <div class="tb-title">${esc(trip.title)}</div>
      <div class="tb-date mono">${dateRange(trip.dateFrom,trip.dateTo)}</div>
      <div class="tb-chips">${chips}</div>
    </div>
    <div class="tb-right">
      <button class="btn btn-ghost-sm" onclick="printTrip()"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg> Print</button>
      <button class="btn btn-secondary-sm" onclick="exportExcel()"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg> Export</button>
      <button class="btn btn-danger-sm" onclick="promptDelete(currentTrip.id)">Delete</button>
    </div>`;

  const opts=(trip.members||[]).map(m=>`<option value="${esc(m)}">${esc(m)}</option>`).join('');
  document.getElementById('exp-paidby').innerHTML=opts;
  document.getElementById('exp-to').innerHTML=opts;
  document.getElementById('exp-type').value='group';
  onExpTypeChange();
  renderExpList(trip);
  renderBreakdown(trip);
}

function onExpTypeChange() {
  const type = document.getElementById('exp-type').value;
  const isTransfer = type === 'transfer';
  document.getElementById('exp-to-wrap').style.display     = isTransfer ? '' : 'none';
  document.getElementById('exp-amount-wrap').style.display = isTransfer ? '' : 'none';
}

async function addExpense() {
  if(!currentTrip)return;
  const type   = document.getElementById('exp-type').value;
  const desc   = document.getElementById('exp-desc').value.trim();
  const paidBy = document.getElementById('exp-paidby').value;
  const to     = type==='transfer' ? document.getElementById('exp-to').value : '';
  const amount = type==='transfer' ? parseFloat(document.getElementById('exp-amount').value)||0 : 0;

  if(!desc){showToast('Enter a description.',true);return;}
  if(type==='transfer'&&to===paidBy){showToast('Sender and recipient cannot be the same.',true);return;}
  if(type==='transfer'&&(!amount||amount<=0)){showToast('Enter a transfer amount.',true);return;}

  try {
    currentTrip=await API.createExpense(currentTrip.id,{type,desc,amount,paidBy,to});
    document.getElementById('exp-desc').value='';
    document.getElementById('exp-amount').value='';
    renderExpList(currentTrip); renderBreakdown(currentTrip);
    showToast('Expense added');
  } catch(e){showToast(e.message,true);}
}

async function deleteExpense(eid) {
  if(!currentTrip)return;
  try {
    currentTrip=await API.deleteExpense(currentTrip.id,eid);
    renderExpList(currentTrip); renderBreakdown(currentTrip);
    showToast('Expense removed');
  } catch(e){showToast(e.message,true);}
}

// ═══════════════════════════════════════════════════════════════════════════════
//  EXPENSE LIST (parent + sub-items inline)
// ═══════════════════════════════════════════════════════════════════════════════
function cycleExpSort() {
  const order=['default','name-asc','name-desc'];
  expSort=order[(order.indexOf(expSort)+1)%order.length];
  if(currentTrip)renderExpList(currentTrip);
}

function renderExpList(trip) {
  const badge=document.getElementById('exp-count-badge');
  const sortBtn=document.getElementById('exp-sort-btn');
  const wrap=document.getElementById('exp-list-wrap');
  badge.textContent=trip.expenses.length;

  const sortLabels={'default':{l:'Sort: Default',i:'↕'},'name-asc':{l:'Sort: A→Z',i:'↑'},'name-desc':{l:'Sort: Z→A',i:'↓'}};
  const sl=sortLabels[expSort];
  sortBtn.innerHTML=`<span style="font-size:.85em;margin-right:.2rem">${sl.i}</span>${sl.l}`;
  sortBtn.classList.toggle('sort-active',expSort!=='default');

  if(!trip.expenses.length){
    wrap.innerHTML='<div style="padding:1.25rem;text-align:center;font-size:.8125rem;color:var(--subtle)">No expenses yet.</div>';
    return;
  }

  const members=trip.members||[];
  let rows=[...trip.expenses];
  if(expSort==='name-asc')  rows.sort((a,b)=>a.paidBy.localeCompare(b.paidBy));
  if(expSort==='name-desc') rows.sort((a,b)=>b.paidBy.localeCompare(a.paidBy));

  const typeConfig={
    group:{label:'Group',cls:'type-badge-group'},
    advance:{label:'Advance',cls:'type-badge-advance'},
    transfer:{label:'Transfer',cls:'type-badge-transfer'}
  };

  wrap.innerHTML=rows.map(e=>{
    const type=e.type||'group';
    const tc=typeConfig[type]||typeConfig.group;
    const idx=members.indexOf(e.paidBy);
    const c=idx>=0?personColor(idx):'#94a3b8';
    const bg=idx>=0?personBg(idx):'rgba(148,163,184,.12)';
    const hasSubItems=e.subItems&&e.subItems.length>0;
    const isGroupLike=type==='group'||type==='advance';

    // Sub-items rows
    const subRows=hasSubItems?e.subItems.map(s=>{
      const split=parseSplitWith(s.splitWith,members);
      const perPerson=fmt(s.amount/Math.max(split.length,1));
      return `<tr class="sub-item-row">
        <td></td><td></td>
        <td class="sub-item-desc">↳ ${esc(s.desc)}</td>
        <td><span class="split-badge">${esc(splitLabel(s.splitWith,members))}</span></td>
        <td class="col-right mono">${fmt(s.amount)}</td>
        <td class="col-right mono muted">${perPerson}</td>
        <td class="col-right">
          <button class="btn-icon-del" onclick="openEditSubModal('${e.id}','${s.id}')" title="Edit" style="color:var(--blue-400);">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
          </button>
          <button class="btn-icon-del" onclick="deleteSubItem('${e.id}','${s.id}')" title="Remove">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg>
          </button>
        </td>
      </tr>`;
    }).join(''):'';

    const toIdx=e.to?members.indexOf(e.to):-1;
    const toColor=toIdx>=0?personColor(toIdx):'#94a3b8';
    const toBg=toIdx>=0?personBg(toIdx):'rgba(148,163,184,.12)';
    const toCell=e.to?`<span class="payer-pill" style="color:${toColor};background:${toBg}">${esc(e.to)}</span>`:`<span class="muted" style="font-size:.75rem;">—</span>`;

    return `
      <table class="data-table exp-parent-table">
        <tbody>
          <tr class="exp-parent-row">
            <td width="80"><span class="type-badge ${tc.cls}">${tc.label}</span></td>
            <td><strong>${esc(e.desc)}</strong></td>
            <td width="120"><span class="payer-pill" style="color:${c};background:${bg}">${esc(e.paidBy)}</span></td>
            <td width="100">${toCell}</td>
            <td class="col-right mono" width="100">${fmt(e.amount)}</td>
            <td class="col-right mono muted" width="90">${isGroupLike&&members.length?fmt(e.amount/members.length):'—'}</td>
            <td class="col-right" width="80">
              ${isGroupLike?`<button class="btn btn-ghost-sm" style="font-size:.7rem;padding:.25rem .5rem;" onclick="openAddSubModal('${e.id}')">+ Sub-item</button>`:''}
              <button class="btn-icon-del" onclick="deleteExpense('${e.id}')" title="Remove expense">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>
              </button>
            </td>
          </tr>
          ${subRows}
          ${hasSubItems?`<tr class="sub-total-row"><td colspan="4" style="padding:.4rem .9rem;font-size:.7rem;color:var(--subtle);">Subtotal</td><td class="col-right mono" style="padding:.4rem .9rem;font-size:.8rem;font-weight:600;color:var(--blue-300);">${fmt(e.amount)}</td><td colspan="2"></td></tr>`:''}
        </tbody>
      </table>
      <div class="exp-table-divider"></div>`;
  }).join('');
}

// ═══════════════════════════════════════════════════════════════════════════════
//  SUB-ITEM MODAL
// ═══════════════════════════════════════════════════════════════════════════════
function buildSplitCheckboxes(members, selected=[]) {
  // selected = array of member names currently in the split
  const allSelected = selected.length === 0 || selected.length === members.length;
  return `
    <label class="split-check-row">
      <input type="checkbox" id="split-all" ${allSelected?'checked':''} onchange="onSplitAllChange(this)"> All members
    </label>
    ${members.map((m,i)=>`
      <label class="split-check-row" style="color:${personColor(i)}">
        <input type="checkbox" class="split-member-cb" value="${esc(m)}" ${allSelected||selected.includes(m)?'checked':''} onchange="onSplitMemberChange()">
        ${esc(m)}
      </label>`).join('')}`;
}

function onSplitAllChange(el) {
  document.querySelectorAll('.split-member-cb').forEach(cb=>cb.checked=el.checked);
}
function onSplitMemberChange() {
  const cbs=[...document.querySelectorAll('.split-member-cb')];
  document.getElementById('split-all').checked=cbs.every(cb=>cb.checked);
}
function getSelectedSplit(members) {
  if(document.getElementById('split-all')?.checked) return 'ALL';
  const checked=[...document.querySelectorAll('.split-member-cb:checked')].map(cb=>cb.value);
  if(!checked.length) return 'ALL';
  if(checked.length===members.length) return 'ALL';
  // Build initials combo
  return checked.map(name=>name[0].toUpperCase()).join('&');
}

function openAddSubModal(expId) {
  if(!currentTrip)return;
  subModalExpId=expId; subModalSid=null;
  document.getElementById('sub-modal-title').textContent='Add Sub-item';
  document.getElementById('sub-desc').value='';
  document.getElementById('sub-amount').value='';
  document.getElementById('sub-split-checkboxes').innerHTML=buildSplitCheckboxes(currentTrip.members);
  document.getElementById('sub-modal').classList.add('open');
  setTimeout(()=>document.getElementById('sub-desc').focus(),80);
}

function openEditSubModal(expId,sid) {
  if(!currentTrip)return;
  const exp=currentTrip.expenses.find(e=>e.id===expId);
  const sub=exp?.subItems.find(s=>s.id===sid);
  if(!sub)return;
  subModalExpId=expId; subModalSid=sid;
  document.getElementById('sub-modal-title').textContent='Edit Sub-item';
  document.getElementById('sub-desc').value=sub.desc;
  document.getElementById('sub-amount').value=sub.amount;
  const selected=parseSplitWith(sub.splitWith,currentTrip.members);
  document.getElementById('sub-split-checkboxes').innerHTML=buildSplitCheckboxes(currentTrip.members,selected);
  document.getElementById('sub-modal').classList.add('open');
}

function closeSubModal() {
  document.getElementById('sub-modal').classList.remove('open');
  subModalExpId=null; subModalSid=null;
}

async function saveSubItem() {
  const desc=document.getElementById('sub-desc').value.trim();
  const amount=parseFloat(document.getElementById('sub-amount').value);
  if(!desc){showToast('Enter a description.',true);return;}
  if(!amount||amount<=0){showToast('Enter a valid amount.',true);return;}
  const splitWith=getSelectedSplit(currentTrip.members);
  try {
    if(subModalSid) {
      currentTrip=await API.updateSubItem(currentTrip.id,subModalExpId,subModalSid,{desc,amount,splitWith});
    } else {
      currentTrip=await API.createSubItem(currentTrip.id,subModalExpId,{desc,amount,splitWith,position:999});
    }
    closeSubModal();
    renderExpList(currentTrip); renderBreakdown(currentTrip);
    showToast(subModalSid?'Sub-item updated':'Sub-item added');
  } catch(e){showToast(e.message,true);}
}

async function deleteSubItem(expId,sid) {
  if(!currentTrip)return;
  try {
    currentTrip=await API.deleteSubItem(currentTrip.id,expId,sid);
    renderExpList(currentTrip); renderBreakdown(currentTrip);
    showToast('Sub-item removed');
  } catch(e){showToast(e.message,true);}
}

// ═══════════════════════════════════════════════════════════════════════════════
//  BREAKDOWN — sub-item aware
// ═══════════════════════════════════════════════════════════════════════════════
function computeBreakdown(trip) {
  const members=trip.members||[], n=members.length;

  // Per-member: how much they owe from sub-items
  const owes=Object.fromEntries(members.map(m=>[m,0]));
  // Per-member: how much they paid (group/advance expenses)
  const paid=Object.fromEntries(members.map(m=>[m,0]));

  const transferSent=Object.fromEntries(members.map(m=>[m,[]]));
  const transferReceived=Object.fromEntries(members.map(m=>[m,[]]));

  (trip.expenses||[]).forEach(e=>{
    const type=e.type||'group';
    if(type==='group'||type==='advance'){
      if(paid[e.paidBy]!==undefined) paid[e.paidBy]+=e.amount;
      // Distribute sub-item costs
      if(e.subItems&&e.subItems.length>0){
        e.subItems.forEach(s=>{
          members.forEach(m=>{ owes[m]+=subItemShareFor(m,s,members); });
        });
      } else {
        // No sub-items: split equally
        members.forEach(m=>{ owes[m]+=e.amount/n; });
      }
    } else if(type==='transfer'){
      if(transferSent[e.paidBy]!==undefined) transferSent[e.paidBy].push(e);
      if(e.to&&transferReceived[e.to]!==undefined) transferReceived[e.to].push(e);
    }
  });

  const netTransfer=Object.fromEntries(members.map(m=>{
    const sent=transferSent[m].reduce((s,e)=>s+e.amount,0);
    const recv=transferReceived[m].reduce((s,e)=>s+e.amount,0);
    return [m,recv-sent];
  }));

  // balance = paid - owes + netTransfer
  const balance=Object.fromEntries(members.map(m=>[m, paid[m]-owes[m]+netTransfer[m]]));
  const totalPaid=(trip.expenses||[]).filter(e=>(e.type||'group')!=='transfer').reduce((s,e)=>s+e.amount,0);

  return {members,paid,owes,netTransfer,balance,totalPaid,transferSent,transferReceived};
}

function computeSettlements(balance) {
  const debtors=Object.entries(balance).filter(([,v])=>v<-0.01).map(([n,v])=>({n,v}));
  const creditors=Object.entries(balance).filter(([,v])=>v>0.01).map(([n,v])=>({n,v}));
  const moves=[];let i=0,j=0;
  while(i<debtors.length&&j<creditors.length){
    const amt=Math.min(-debtors[i].v,creditors[j].v);
    moves.push({from:debtors[i].n,to:creditors[j].n,amt:Math.round(amt*100)/100});
    debtors[i].v+=amt; creditors[j].v-=amt;
    if(Math.abs(debtors[i].v)<0.01)i++;
    if(Math.abs(creditors[j].v)<0.01)j++;
  }
  return moves;
}

function renderBreakdown(trip) {
  const section=document.getElementById('breakdown-section');
  if(!trip.expenses.length||!trip.members.length){section.style.display='none';return;}
  section.style.display='block';

  const {members,paid,owes,netTransfer,balance,totalPaid,transferSent,transferReceived}=computeBreakdown(trip);
  const settlements=computeSettlements({...balance});
  const gCount=trip.expenses.filter(e=>(e.type||'group')==='group').length;
  const aCount=trip.expenses.filter(e=>e.type==='advance').length;
  const tCount=trip.expenses.filter(e=>e.type==='transfer').length;

  document.getElementById('stat-grid').innerHTML=[
    {label:'Total (Group+Advance)',value:fmt(totalPaid),hint:`${gCount} group, ${aCount} advance, ${tCount} transfer`},
    {label:'Members',value:String(members.length),hint:'in this trip'},
    ...members.map(m=>({label:m,value:fmt(paid[m]),hint:balance[m]>=0.01?`gets back ${fmt(balance[m])}`:balance[m]<=-0.01?`owes ${fmt(Math.abs(balance[m]))}`:' settled'}))
  ].map(d=>`<div class="stat-cell"><div class="stat-label">${esc(d.label)}</div><div class="stat-value">${d.value}</div><div class="stat-hint">${esc(d.hint)}</div></div>`).join('');

  document.getElementById('person-grid').innerHTML=members.map((m,i)=>{
    const bal=balance[m];
    const isOwe=bal<-0.01,isGet=bal>0.01;
    const c=personColor(i);
    const badgeClass=isOwe?'badge-red':isGet?'badge-green':'badge-muted';
    const badgeTxt=isOwe?'Owes':isGet?'Gets Back':'Settled';
    const balClass=isOwe?'bal-owe':isGet?'bal-get':'bal-even';
    const footLabel=isOwe?'Still Owes':isGet?'Gets Back':'Settled';
    const cardId=`pc-detail-${i}`;
    const sentLines=(transferSent[m]||[]).map(e=>`<div class="pc-detail-row"><span class="pc-detail-label">→ Sent to ${esc(e.to)}</span><span class="pc-detail-val neg">−${fmt(e.amount)}</span></div>`).join('');
    const recvLines=(transferReceived[m]||[]).map(e=>`<div class="pc-detail-row"><span class="pc-detail-label">← Received from ${esc(e.paidBy)}</span><span class="pc-detail-val pos">+${fmt(e.amount)}</span></div>`).join('');
    const hasDetail=sentLines||recvLines;
    return `<div class="person-card">
      <div class="pc-head" onclick="togglePcDetail('${cardId}')" style="cursor:pointer;">
        <span class="pc-name" style="color:${c}">${esc(m)}</span>
        <div style="display:flex;align-items:center;gap:.5rem;">
          <span class="badge ${badgeClass}">${badgeTxt}</span>
          ${hasDetail?`<svg class="pc-chevron" id="chev-${cardId}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>`:''}
        </div>
      </div>
      <div class="pc-body">
        <div class="pc-row"><span>Total paid</span><span class="mono">${fmt(paid[m])}</span></div>
        <div class="pc-row"><span>Share owed</span><span class="mono">${fmt(owes[m])}</span></div>
      </div>
      ${hasDetail?`<div class="pc-detail" id="${cardId}">${sentLines}${recvLines}</div>`:''}
      <div class="pc-foot"><span class="pc-foot-label">${footLabel}</span><span class="pc-balance ${balClass}">${fmt(bal)}</span></div>
    </div>`;
  }).join('');

  const sl=document.getElementById('settle-list');
  if(!settlements.length){sl.innerHTML='<div class="settle-ok">✓ All members are settled — no transfers needed.</div>';}
  else{sl.innerHTML=settlements.map(s=>{
    const fi=members.indexOf(s.from),ti=members.indexOf(s.to);
    return `<div class="settle-row"><span class="settle-name" style="color:${personColor(fi>=0?fi:0)}">${esc(s.from)}</span><svg class="settle-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg><span class="settle-name" style="color:${personColor(ti>=0?ti:0)}">${esc(s.to)}</span><span class="settle-amount">${fmt(s.amt)}</span></div>`;
  }).join('');}
}

function togglePcDetail(id) {
  const el=document.getElementById(id),chev=document.getElementById('chev-'+id);
  if(!el)return; const open=el.classList.toggle('open');
  if(chev) chev.style.transform=open?'rotate(180deg)':'';
}

// ═══════════════════════════════════════════════════════════════════════════════
//  DELETE TRIP
// ═══════════════════════════════════════════════════════════════════════════════
function promptDelete(id){pendingDeleteId=id;document.getElementById('del-modal').classList.add('open');}
function closeDelModal(){document.getElementById('del-modal').classList.remove('open');pendingDeleteId=null;}
async function confirmDelete(){
  if(!pendingDeleteId)return;
  try{await API.deleteTrip(pendingDeleteId);pendingDeleteId=null;currentTrip=null;closeDelModal();showToast('Trip deleted');showView('home');}
  catch(e){showToast(e.message,true);closeDelModal();}
}

// ═══════════════════════════════════════════════════════════════════════════════
//  PRINT + EXCEL EXPORT
// ═══════════════════════════════════════════════════════════════════════════════
function printTrip(){window.print();}

function exportExcel(){
  if(!currentTrip)return;
  const trip=currentTrip;
  const {members,paid,owes,balance}=computeBreakdown(trip);
  const settlements=computeSettlements({...balance});
  const wb=XLSX.utils.book_new();

  // Sheet 1: detailed expenses with sub-items
  const expRows=[
    ['ICTMU Trip Expense Breakdown'],
    ['Trip:',trip.title],['Period:',dateRange(trip.dateFrom,trip.dateTo)],['Members:',members.join(', ')],[],
    ['#','Type','Description','Paid By','','Sub-item','Split With','Amount (₱)','Per Person (₱)']
  ];
  let rowNum=0;
  (trip.expenses||[]).forEach(e=>{
    rowNum++;
    if(e.subItems&&e.subItems.length>0){
      expRows.push([rowNum,e.type,e.desc,e.paidBy,'','','',e.amount,'']);
      e.subItems.forEach(s=>{
        const split=parseSplitWith(s.splitWith,members);
        expRows.push(['','','','','',s.desc,s.splitWith,s.amount,+(s.amount/Math.max(split.length,1)).toFixed(2)]);
      });
    } else {
      expRows.push([rowNum,e.type,e.desc,e.paidBy,'','—','ALL',e.amount,members.length?+(e.amount/members.length).toFixed(2):'']);
    }
  });
  const ws1=XLSX.utils.aoa_to_sheet(expRows);
  ws1['!cols']=[{wch:4},{wch:10},{wch:28},{wch:12},{wch:4},{wch:28},{wch:12},{wch:12},{wch:12}];
  XLSX.utils.book_append_sheet(wb,ws1,'Expenses');

  // Sheet 2: settlement
  const setRows=[['Settlement Summary'],[],
    ['Member','Paid (₱)','Owes (₱)','Balance (₱)','Status']
  ];
  members.forEach(m=>{const bal=balance[m];setRows.push([m,paid[m],owes[m],bal,bal>=0.01?'Gets Back':bal<=-0.01?'Owes':'Settled']);});
  setRows.push([],['Settle Up'],['From','To','Amount (₱)']);
  if(!settlements.length) setRows.push(['—','—','All settled']);
  else settlements.forEach(s=>setRows.push([s.from,s.to,s.amt]));
  const ws2=XLSX.utils.aoa_to_sheet(setRows);
  ws2['!cols']=[{wch:20},{wch:14},{wch:14},{wch:14},{wch:12}];
  XLSX.utils.book_append_sheet(wb,ws2,'Settlement');

  const safe=trip.title.replace(/[^a-zA-Z0-9\s-]/g,'').trim().replace(/\s+/g,'-');
  XLSX.writeFile(wb,`${safe}-expense-breakdown.xlsx`);
}

// ═══════════════════════════════════════════════════════════════════════════════
//  INIT
// ═══════════════════════════════════════════════════════════════════════════════
document.addEventListener('DOMContentLoaded',()=>{
  document.getElementById('login-pass').addEventListener('keydown',e=>{if(e.key==='Enter')doLogin();});
  document.getElementById('login-user').addEventListener('keydown',e=>{if(e.key==='Enter')document.getElementById('login-pass').focus();});
  document.getElementById('del-modal').addEventListener('click',e=>{if(e.target===document.getElementById('del-modal'))closeDelModal();});
  document.getElementById('sub-modal').addEventListener('click',e=>{if(e.target===document.getElementById('sub-modal'))closeSubModal();});
  boot();
});
