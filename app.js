'use strict';
const fetch=window.snapDishMobileApi;
const $=id=>document.getElementById(id);
const el=(tag,value,cls)=>{const e=document.createElement(tag);if(value!==undefined)e.textContent=value;if(cls)e.className=cls;return e};
const nameKey=s=>s.trim().toLowerCase();
const day=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const storageRules={
 poultry:['Raw poultry (chicken/turkey)',1,2,'purchase'],ground:['Raw ground meat',1,2,'purchase'],steak:['Raw beef/pork/lamb steaks, chops, roasts',3,5,'purchase'],fish:['Fresh raw finfish',1,3,'purchase'],eggs:['Raw shell eggs',21,35,'purchase'],hardeggs:['Hard-cooked eggs',7,7,'prepared'],leftovers:['Cooked meat/poultry, soups, pizza leftovers',3,4,'prepared'],bacon:['Bacon',7,7,'purchase'],sausage:['Raw sausage',1,2,'purchase'],deli:['Opened deli meat',3,5,'opened'],sealedDeli:['Unopened deli meat',14,14,'purchase'],hotdog:['Opened hot dogs',7,7,'opened'],sealedHotdog:['Unopened hot dogs',14,14,'purchase'],unknown:['Other / unknown (manual review)',0,0,'manual']
};
function addDays(date,n){const d=new Date(date+'T00:00:00Z');if(!Number.isFinite(+d))return '';d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
function suggestType(name){
 const n=name.toLowerCase();
 if(/\b(chicken|turkey)\b/.test(n)&&!/cooked|deli|ground|sausage|leftover/.test(n))return 'poultry';
 if(/ground (beef|pork|turkey|chicken|meat)/.test(n))return 'ground';
 if(/\b(egg|eggs)\b/.test(n)&&!/cooked|boiled|salad/.test(n))return 'eggs';
 if(/\b(salmon|tilapia|cod|trout|raw fish)\b/.test(n))return 'fish';
 return 'unknown';
}
function newInventoryId(){return Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)}
function newItem(name){return {id:newInventoryId(),name,date:'',recorded:day(),basis:'scan',storageType:suggestType(name),labelDate:'',verified:false,hold:true}}
function evaluateStorage(i){
 if(!i.basis)return i;
 const r=i.storageLocation==='freezer'||i.storageLocation==='pantry'?storageRules.unknown:storageRules[i.storageType]||storageRules.unknown;
 i.hold=true;i.date='';i.window='';
 if(i.storageLocation!=='unknown'&&i.recorded&&i.recorded<=day()&&i.basis===r[3]&&i.verified){
  if(r[3]==='manual'){if(i.labelDate){i.date=i.labelDate;i.hold=false}}
  else{const early=addDays(i.recorded,r[1]),late=addDays(i.recorded,r[2]);i.window=early+(early!==late?' to '+late:'');i.date=i.labelDate&&i.labelDate<early?i.labelDate:early;i.hold=false}
 }
 return i;
}
function field(label,input){const wrap=el('label',undefined,'storage-field');wrap.append(el('span',label),input);return wrap}
function selectOptions(options,value){const s=el('select');for(const [v,label] of options){const o=el('option',label);o.value=v;s.append(o)}s.value=value;return s}
const read=(key,def)=>{try{return JSON.parse(localStorage.getItem(key))??def}catch{return def}};
const store=(key,val)=>{try{localStorage.setItem(key,JSON.stringify(val));return true}catch{return false}};
const validItems=a=>Array.isArray(a)&&a.every(i=>i&&typeof i.name==='string'&&typeof i.date==='string')?a.slice(0,30):[];
const barcodeCacheKey='snapdish-verified-barcodes-v10',catalogTTL=30*24*60*60*1000;
let barcodeCache=read(barcodeCacheKey,{});
if(!barcodeCache||typeof barcodeCache!=='object'||Array.isArray(barcodeCache))barcodeCache={};
function barcodeKey(code){return SnapValid(code)?code.padStart(14,'0'):''}
function matchingProduct(code,product){return !!(product?.found&&barcodeKey(code)&&barcodeKey(code)===barcodeKey(product.barcode)&&typeof product.name==='string')}
function cachedProduct(code){const key=barcodeKey(code),entry=key&&barcodeCache[key],age=Date.now()-Number(entry?.verifiedAt);return entry&&age>=0&&age<catalogTTL&&matchingProduct(code,entry.product)?entry:null}
function cacheConfirmedProducts(items){for(const i of items){if(matchingProduct(i.barcode,i.product)&&nameKey(i.name)===nameKey(i.product.name)&&i.productConfirmed){const key=barcodeKey(i.barcode);const existing=barcodeCache[key];if(!existing||existing.product!==i.product)barcodeCache[key]={product:i.product,verifiedAt:i.productVerifiedAt||Date.now()}}}
 barcodeCache=Object.fromEntries(Object.entries(barcodeCache).sort((a,b)=>Number(b[1]?.verifiedAt||0)-Number(a[1]?.verifiedAt||0)).slice(0,150));store(barcodeCacheKey,barcodeCache)
}
function storageSuggestion(name,product){
 const n=(name+' '+(product?.category||'')+' '+(product?.description||'')).toLowerCase();
 if(/\bfrozen\b|\bfreezer\b/.test(n))return {location:'freezer',type:'unknown',text:'Catalog suggests frozen food. Verify package instructions and actual storage. Use a manual quality-review date; do not apply fresh refrigerated limits.'};
 if(/\bshelf.stable\b|\bcanned\b|\bdried\b|\bdry pasta\b|\buncooked rice\b/.test(n))return {location:'pantry',type:'unknown',text:'Possibly shelf-stable before opening. Confirm the label and whether it has been opened; set a manual review date.'};
 const type=suggestType(name);if(type!=='unknown')return {location:'fridge',type,text:'Possible refrigerated category: '+storageRules[type][0]+'. Confirm actual condition and purchase/opening/preparation date.'};
 if(/\bmilk\b|\byogurt\b|\bcheese\b|\bperishable\b/.test(n))return {location:'fridge',type:'unknown',text:'Possibly refrigerated. Check the label; use a manual review date if no exact federal category applies.'};
 return {location:'unknown',type:'unknown',text:'Storage is not established by barcode. Check package instructions and select the actual location.'}
}
// Suggestions are deterministic and conservative: barcode metadata is not evidence of actual storage.
function smartStorageProposal(i){
 if(!i.hold||i.sample||i.quantity===0)return null;
 const product=(i.productConfirmed&&matchingProduct(i.barcode,i.product))?i.product:null;
 const n=(i.name+' '+(product?.category||'')+' '+(product?.description||'')).toLowerCase();
 const simple=i.name.trim().toLowerCase();
 let location='unknown',type='unknown';
 if(/\bfrozen\b|\bkeep frozen\b/.test(n)){location='freezer'}
 else if(!/refrigerat|keep cold|perishable/.test(n)&&(/\bshelf.stable\b|\bdry pasta\b|\buncooked rice\b/.test(n)||/^(dry rice|rice|dry pasta|dried beans|dried lentils|flour|sugar)$/.test(simple))){location='pantry'}
 else if(!/\b(cooked|prepared|smoked|breaded|blackened|salad|soup|sandwich|deli|sausage|seasoned|marinated|ready.to.eat|canned)\b/.test(n)){
  if(/\braw (chicken|turkey|poultry)\b/.test(n)||/^(chicken|chicken breast|chicken thighs|turkey)$/.test(simple))type='poultry';
  else if(/\b(?:raw )?ground (beef|pork|turkey|chicken|meat)\b/.test(n))type='ground';
  else if(/\b(raw shell eggs|fresh eggs)\b/.test(n)||/^(eggs|shell eggs)$/.test(simple))type='eggs';
  else if(/\b(raw|fresh) (salmon|tilapia|cod|trout|fish|finfish)\b/.test(n))type='fish';
  if(type!=='unknown')location='fridge';
 }
 if(location==='unknown'&&i.storageLocation==='fridge'&&i.storageType!=='unknown'&&i.basis===storageRules[i.storageType]?.[3]){location='fridge';type=i.storageType}
 if(location==='unknown'&&/\b(refrigerated|keep refrigerated|keep cold|yogurt|milk|cheese)\b/.test(n)&&!/shelf.stable|powder|dried|non.refrigerated|canned/.test(n)){location='fridge';type='unknown'}
 // Never silently override conflicting user-entered storage settings.
 if(i.verified||i.storageLocation&&i.storageLocation!=='unknown'&&i.storageLocation!==location)return null;
 if(location==='unknown')return null;
 const basis=location==='fridge'?storageRules[type][3]:'manual';
 const recorded=validDay(i.recorded)&&i.recorded<=day()?i.recorded:day();
 const labelDate=i.labelDate||'';
 return {location,type,basis,recorded,labelDate,review:location==='fridge'?(type==='unknown'?labelDate:addDays(recorded,storageRules[type][1])):labelDate||addDays(day(),7)};
}
function applySmartStorage(i,proposal,recorded,review){
 if(!proposal||!validDay(recorded)||recorded>day()||!validDay(review))return null;
 const labelDate=proposal.basis==='manual'?(i.labelDate&&i.labelDate<review?i.labelDate:review):i.labelDate||'';
 const next=evaluateStorage({...i,storageLocation:proposal.location,storageType:proposal.type,basis:proposal.basis,recorded,labelDate,verified:true});
 if(next.hold||!next.date||next.date<=day())return null;
 return next;
}
function drawSmartStorage(){
 const area=$('smartStorage'),list=$('smartStorageList'),button=$('smartStorageSave');list.replaceChildren();
 const pending=draft.filter(i=>i.hold&&!i.sample&&i.quantity!==0);area.hidden=!pending.length;button.disabled=true;
 if(!pending.length)return;
 const rows=[];for(const i of pending){const p=smartStorageProposal(i);if(!p)continue;
  const row=el('div',undefined,'smart-storage-row'),check=el('input'),date=el('input'),review=el('input'),hint=el('p','','muted');check.type='checkbox';date.type='date';date.max=day();date.value=p.recorded;review.type='date';review.value=p.review;
  const locationLabel=({fridge:'Refrigerator',freezer:'Freezer',pantry:'Room-temperature pantry'})[p.location];
  const label=el('label',undefined,'check');label.append(check,el('span','I confirm '+i.name+' — '+locationLabel+(p.location==='fridge'&&p.type!=='unknown'?' / '+storageRules[p.type][0]:'')+'. The actual date, storage conditions and package instructions agree.'));
  const redraw=()=>{if(p.basis!=='manual'){const rule=storageRules[p.type];const calculated=addDays(date.value,rule[1]);review.value=i.labelDate&&i.labelDate<calculated?i.labelDate:calculated;review.disabled=true;hint.textContent='Suggested review by '+review.value+' (federal refrigerated guidance; not a safety guarantee). Confirm the actual '+p.basis+' date, not just the scan date.'}else if(p.location==='fridge'){hint.textContent='No exact refrigerated category identified. Enter a package-supported review date and verify the storage instructions.'}else{hint.textContent='App check-in reminder, not an expiration date. Confirm appropriate continuous storage and use an earlier package date if applicable. Unopened shelf-stable foods only for pantry storage.'}button.disabled=!rows.some(r=>r.check.checked);};
  date.onchange=review.onchange=()=>{check.checked=false;redraw()};check.onchange=()=>{button.disabled=!rows.some(r=>r.check.checked)};
  row.append(el('strong',i.name),el('p',locationLabel+' • '+(p.basis==='manual'?'Check package / quality':'Suggested '+storageRules[p.type][0]),'recipe-meta'),field(p.basis==='manual'?'Recorded date (scan or purchase)':p.basis[0].toUpperCase()+p.basis.slice(1)+' date (confirm actual)',date),field(p.location==='fridge'&&p.type==='unknown'?'Package-supported review date (required)':'Review by',review),hint,label);rows.push({i,p,check,date,review});list.append(row);redraw();
 }
 const unknown=pending.length-rows.length;if(unknown)list.append(el('p',unknown+' ingredient(s) cannot be classified confidently. Open their storage details below; they remain on hold.','muted'));
 button.onclick=()=>{if(busy)return;const selected=rows.filter(r=>r.check.checked);if(!selected.length)return;const next=selected.map(r=>applySmartStorage(r.i,r.p,r.date.value,r.review.value));if(next.some(x=>!x)){status('smartStorageStatus','Check the actual dates. A past or invalid review date cannot be used.');return}selected.forEach((r,n)=>Object.assign(r.i,next[n]));drawDraft();$('confirm').checked=true;$('save').onclick()};
}
function productImage(data,cls){if(!data?.image)return null;try{const u=new URL(data.image);if(u.protocol!=='https:'||u.hostname!=='images.openfoodfacts.org'||u.port||u.username||u.password)return null;const img=el('img',undefined,cls);img.src=u.href;img.alt='Catalog package photo of '+data.name;img.loading='lazy';img.referrerPolicy='no-referrer';img.onerror=()=>{img.hidden=true};return img}catch{return null}}
const kitchenSnapshot=read('snapdish-kitchen-v7',null);
const pendingDraft=read('snapdish-pending-draft-v8',null);
const scanInbox=read('snapdish-scan-inbox-v8',[]);
let pantry=validItems(kitchenSnapshot?.pantry??read('snapdish-pantry-v3',[])).map(i=>({...((i.basis||i.sample)?i:{...newItem(i.name),recorded:'',labelDate:i.date,hold:true}),id:i.id||newInventoryId()}));
let draft=(Array.isArray(pendingDraft)?validItems(pendingDraft):pantry).map(i=>({...i,id:i.id||pantry.find(p=>nameKey(p.name)===nameKey(i.name))?.id||newInventoryId()}));
let candidates=Array.isArray(scanInbox)?scanInbox.filter(c=>c&&typeof c.name==='string').slice(0,60).map(c=>({...c,selected:false})):[],busy=false,photoUrl=null,metrics=read('snapdish-metrics-v3',[]);
let inventoryArchive=Array.isArray(kitchenSnapshot?.archive)?kitchenSnapshot.archive:[];
if(!Array.isArray(metrics))metrics=[];
let chosenPhoto=null,scanRecorded=day();let cloud=false,recipeCollection=[],recipeContext="",recipeBatch=0;
const status=(id,msg)=>{$(id).textContent=msg};
function controls(){
 $('scan').disabled=busy||!chosenPhoto||$('provider').value==='demo';
 $('approve').disabled=busy||!candidates.some(c=>c.selected);
 $('save').disabled=busy||!$('confirm').checked;
 $('generate').disabled=busy||!eligiblePantry().length;
 for(const id of ['provider','photo','camera','region','sample','clear','ingredient','confirm','restrictions','recipeTarget','maxTime','mealStyle','maxMissing','usualServings','prioritizeSoon','unknownTime'])$(id).disabled=busy;
}
function stats(){
 const today=day(),soon=new Date();soon.setDate(soon.getDate()+3);
 const limit=[soon.getFullYear(),String(soon.getMonth()+1).padStart(2,'0'),String(soon.getDate()).padStart(2,'0')].join('-');
 $('pantryCount').textContent=pantry.length;
 $('soonCount').textContent=pantry.filter(i=>!i.hold&&i.quantity!==0&&i.date>today&&i.date<=limit).length;
 $('pastCount').textContent=pantry.filter(i=>i.quantity!==0&&(i.hold||(i.date&&i.date<=today))).length;
 const due=inventoryArchive.filter(a=>!a.resolved&&a.reason==='review-due').length; $('pastCount').textContent=Number($('pastCount').textContent)+due;
 const review=pantry.filter(i=>pantryState(i)==='review').length,ready=pantry.filter(i=>pantryState(i)==='ready').length;
 $('homeReview').hidden=!review;
 status('homeReviewTitle',review+' ingredient'+(review===1?'':'s')+' need'+(review===1?'s':'')+' storage review');
 status('homeReviewText',ready?ready+' ingredient(s) are available for recipe matching.':'Confirm storage history on one or more ingredients before using pantry-based recipes.');
 const next=$('homeNext');next.href=due?'#review-queue':review?'#pantry':ready?'#recipes':'#scanner';next.textContent=due?'Review ingredients due':review?'Review ingredients':ready?'Find a meal':'Scan my ingredients';
 drawLifecycle();drawPantryOverview();controls();
}
function pantryDateSummary(i){
 if(i.date)return {text:'Review by '+i.date,kind:'confirmed'};
 if(i.quantity===0)return {text:'Out of stock',kind:'unknown'};
 const proposal=smartStorageProposal(i),r=proposal&&storageRules[proposal.type];
 if(proposal?.location==='fridge'&&r&&r[1]>0&&validDay(i.recorded)&&i.recorded<=day()){
  const early=addDays(i.recorded,r[1]),late=addDays(i.recorded,r[2]);
  return {text:'Suggested '+early+(late!==early?' to '+late:'')+' - verify actual '+r[3]+' date and storage',kind:'tentative'};
 }
 if(i.labelDate&&validDay(i.labelDate))return {text:'Package/manual date '+i.labelDate+' - verify storage',kind:'tentative'};
 return {text:'Review date needed - check package and storage',kind:'unknown'};
}
function drawPantryOverview(){
 const box=$('pantryOverviewList');box.replaceChildren();
 const savedIds=new Set(pantry.map(p=>p.id)),pending=draft.filter(i=>!savedIds.has(i.id));const rows=[...pantry.map(i=>({i,saved:true})),...pending.map(i=>({i,saved:false}))];
 $('pantryOverviewCount').textContent=pantry.length+' saved | '+pending.length+' awaiting save';
 if(!rows.length)box.append(el('p','No active groceries yet. Scan a receipt or add an ingredient.','muted'));
 for(const entry of rows){const i=entry.i,d=pantryDateSummary(i),row=el('div',undefined,'pantry-overview-row'),head=el('div',undefined,'pantry-overview-head'),state=el('span',entry.saved?(pantryState(i)==='review'?'Saved - review needed':'Saved'):'Pending save','pantry-pill '+(entry.saved&&pantryState(i)==='ready'?'ready':'review'));
 head.append(el('strong',i.name),state);row.append(head,el('p',d.text,'pantry-date '+d.kind),el('p',inventoryQuantityText(i,'Quantity unknown'),'muted'));
 const edit=el('button','Review item','subtle');edit.type='button';edit.onclick=()=>{const found=draft.find(x=>x.id===i.id);if(!found)return status('pantryStatus','This saved item is removed in your pending draft. Save or revert the draft first.');$('pantryFilter').value='all';openPantryName=found.name;drawDraft(false);$('inventory').scrollIntoView({behavior:'smooth',block:'start'});};row.append(edit);box.append(row);}
}
function pantryState(i){return i.quantity===0?'empty':i.hold||(i.date&&i.date<=day())?'review':'ready'}
let editingPantry=Array.isArray(pendingDraft);
function dirty(){ editingPantry=true;const persisted=store('snapdish-pending-draft-v8',draft); $('confirm').checked=false;status('draftStatus',draft.length+' draft ingredients. '+(persisted?'Save after review.':'Draft memory unavailable; do not close this tab.'));drawSmartStorage();drawPantryOverview();controls();}
let openPantryName='';
function drawDraft(markDirty=true){
 const box=$('inventory');box.replaceChildren();
 const filter=$('pantryFilter').value||'all';let shown=0;
 draft.forEach((i,n)=>{
  if(filter!=='all'&&(filter==='soon'?!(pantryState(i)==='ready'&&i.date&&i.date<=addDays(day(),3)):pantryState(i)!==filter))return;shown++;
  const row=el('details',undefined,'storage-row pantry-item'),name=el('input'),remove=el('button','Remove','subtle'),header=el('summary'),displayName=el('span',i.name,'pantry-name'),qtyText=el('span','','pantry-quantity'),pill=el('span','','pantry-pill');
  function refreshHeader(){const state=pantryState(i);displayName.textContent=i.name||'Ingredient';qtyText.textContent=inventoryQuantityText(i,'Qty unknown');pill.textContent=state==='review'?'Review':state==='empty'?'Out of stock':'Ready';pill.className='pantry-pill '+state}
  refreshHeader();const thumbnail=productImage(i.product,'pantry-thumbnail');if(thumbnail)header.append(thumbnail);header.append(displayName,qtyText,pill);row.append(header);if(openPantryName&&i.name===openPantryName)row.open=true;
  name.value=i.name;name.maxLength=80;name.setAttribute('aria-label','Ingredient '+(n+1));name.oninput=()=>{i.name=name.value;if(i.product&&nameKey(i.name)!==nameKey(i.product.name))i.productConfirmed=false;invalidate();refreshHeader();dirty()};
  remove.type='button';remove.onclick=()=>{draft.splice(n,1);drawDraft();dirty()};
    let invalidate=()=>{};const top=el('div',undefined,'storage-top');top.append(field('Ingredient',name),remove);row.append(top);if(matchingProduct(i.barcode,i.product)){const product=el('details',undefined,'pantry-product');product.append(el('summary','Product details'),el('p',i.product.description||i.product.name),el('p',[i.product.brand,i.product.packageSize,'Barcode '+i.barcode].filter(Boolean).join(' | '),'muted'),productSourceLink('View catalog record','https://world.openfoodfacts.org/product/'+i.barcode));row.append(product)}
  const qty=el('input'),unit=selectOptions(unitOptions,normalizeInventoryUnit(i.unit)||'');qty.type='number';qty.min='0';qty.max='100000';qty.step='any';qty.placeholder='Unknown';qty.value=i.quantity??i.quantityHint?.amount??'';
  const qtyNotice=el('p','','muted');qtyNotice.setAttribute('role','status');const refreshQtyNotice=()=>{qtyNotice.textContent=!validQuantity(normalizeDraftQuantity(i))?'Invalid amount. Enter 0 to 100000 or tap Set quantity unknown.':qty.value!==''&&!normalizeInventoryUnit(unit.value)?(i.quantityHint?.unit?'Original unit: '+i.quantityHint.unit+'. ':'')+'No recognized unit: you can still save. The amount will remain unverified until you choose a unit.':'Quantity and unit are optional. Enter both only when known.'};refreshQtyNotice();
  const updateQty=()=>{i.quantity=qty.value===''?null:Number(qty.value);i.unit=unit.value;delete i.quantityHint;refreshQtyNotice();refreshHeader();dirty()};
  qty.oninput=unit.onchange=updateQty;const quantities=el('div',undefined,'quantity-fields');quantities.append(field('Quantity on hand',qty),field('Unit',unit));row.append(quantities,qtyNotice);const unknownQty=el('button','Set quantity unknown','subtle');unknownQty.type='button';unknownQty.onclick=()=>{qty.value='';unit.value='';updateQty()};row.append(unknownQty);
  const storage=el('details',undefined,'storage-details'),summary=el('summary',i.hold?'Storage details - review needed':i.date?'Storage review: '+i.date:'Storage details');storage.append(summary);row.append(storage);
  if(!i.basis){
    const date=el('input');date.type='date';date.value=i.date;date.oninput=()=>{i.date=date.value;refreshHeader();dirty()};
    const update=el('button','Add storage details','secondary');update.type='button';update.onclick=()=>{const old=i.date,id=i.id;Object.assign(i,newItem(i.name),{id});delete i.sample;i.labelDate=old;drawDraft()};
    storage.append(field('Existing manual reminder',date),el('p','Fictional sample ingredient. Add storage details if using actual food.','muted'),update);
  }else{
    const recorded=el('input');recorded.type='date';recorded.max=day();recorded.value=i.recorded;
    const basis=selectOptions([['scan','Scan date (age unknown)'],['purchase','Purchase date'],['prepared','Preparation date'],['opened','Opening date'],['manual','Manual review / label']],i.basis);
    const type=selectOptions(Object.entries(storageRules).map(([k,r])=>[k,r[0]]),i.storageType);
    const location=selectOptions([['unknown','Unknown / confirm'],['fridge','Refrigerator'],['freezer','Freezer'],['pantry','Room-temperature pantry']],i.storageLocation||(i.storageType!=='unknown'?'fridge':'unknown'));
    const labelDate=el('input');labelDate.type='date';labelDate.value=i.labelDate||'';
    const checked=el('input');checked.type='checkbox';checked.checked=!!i.verified;
    const verify=el('label',undefined,'check');verify.append(checked,el('span','I verified the food type, date and continuous appropriate storage.'));
    const message=el('p',undefined,'notice');
    const refresh=(mark=true)=>{evaluateStorage(i);refreshHeader();summary.textContent=i.hold?'Storage details - review needed':i.date?'Storage review: '+i.date:'Storage details';message.textContent=i.hold?'On hold: confirm location, correct date basis, food type and storage history (manual review requires a date). Scanning does not establish freshness.':(i.window?'Federal refrigerated guidance: '+i.window+'. ':'Manual review. ')+'Review by '+i.date+'; not a safety guarantee.';if(mark)dirty()};
    const change=()=>{i.recorded=recorded.value;i.basis=basis.value;i.storageType=type.value;i.storageLocation=location.value;i.labelDate=labelDate.value;i.verified=false;checked.checked=false;refresh()};
    invalidate=()=>{i.verified=false;checked.checked=false;refresh()};recorded.onchange=basis.onchange=type.onchange=labelDate.onchange=change;location.onchange=()=>{if(location.value==='freezer'||location.value==='pantry'){basis.value='manual';type.value='unknown'}change()};checked.onchange=()=>{i.verified=checked.checked;refresh()};
    const fields=el('div',undefined,'storage-fields');fields.append(field('Storage location (confirm)',location),field('Recorded date',recorded),field('Date means',basis),field('Food type / condition',type),field('Package date or manual review date',labelDate));
    storage.append(el('p',storageSuggestion(i.name,i.product).text,'muted'),fields,verify,message,productSourceLink('Federal cold-storage guidance','https://www.foodsafety.gov/food-safety-charts/cold-food-storage-charts'));refresh(false);if(row.open&&i.hold)storage.open=true;row.addEventListener('toggle',()=>{if(row.open&&i.hold)storage.open=true});
  }
  if(knownStock(i)&&i.quantity>0)storage.append(discardControl(i));if(pantry.some(p=>p.id===i.id))row.append(lifecycleControls(i));box.append(row);
 });
 if(!shown)box.append(el('p','No ingredients in this view. Choose another filter or add an ingredient.','muted'));openPantryName='';drawPantryOverview();if(markDirty)dirty();else{drawSmartStorage();if(!editingPantry)status('draftStatus',draft.length+' saved ingredient(s). Tap an item to edit.');}
}
$('addForm').onsubmit=e=>{e.preventDefault();if(busy)return;const name=$('ingredient').value.trim();if(!name)return;if(draft.length>=30)return status('pantryStatus','Maximum 30 ingredients.');if(draft.some(i=>nameKey(i.name)===nameKey(name)))return status('pantryStatus','That ingredient is already in the draft.');draft.push(newItem(name));openPantryName=name;$('pantryFilter').value='all';$('ingredient').value='';drawDraft()};
$('sample').onclick=()=>{if(draft.length&&!confirm('Replace the unsaved draft with sample ingredients?'))return;draft=['Rice','Spinach','Carrots','Chickpeas','Lemon'].map(name=>({name,date:'',sample:true}));$('pantryFilter').value='all';drawDraft()};
$('clear').onclick=()=>{if(confirm('Clear the draft? Your saved pantry changes only when you save again.')){draft=[];drawDraft()}};
$('pantryFilter').onchange=()=>drawDraft(false);
$('confirm').onchange=controls;
$('save').onclick=()=>{
 if(busy||!$('confirm').checked)return;
 const clean=draft.map(i=>evaluateStorage(normalizeDraftQuantity({...i,name:i.name.trim()})));
 const invalid=clean.find(i=>!validQuantity(i));if(invalid){$('pantryFilter').value='all';openPantryName=invalid.name;drawDraft(false);const row=$('inventory').children[draft.findIndex(i=>i.id===invalid.id)];row?.scrollIntoView({behavior:'smooth',block:'start'});return status('pantryStatus',invalid.name+': enter a number from 0 to 100000, or tap Set quantity unknown.')}
 if(clean.some(i=>!i.name||i.name.length>80||/[\x00-\x1f]/.test(i.name))||new Set(clean.map(i=>nameKey(i.name))).size!==clean.length)return status('pantryStatus','Enter unique, valid ingredient names.');
 if(!commitInventory(clean,mealPlan,usageLog,{archiveRemoved:true}))return status('pantryStatus','Browser storage unavailable; pantry was not saved.');
 cacheConfirmedProducts(pantry);
 draft=pantry.map(i=>({...i}));editingPantry=false;store('snapdish-pending-draft-v8',null);$('confirm').checked=false;drawDraft(false);resetRecipes();resetOnline();drawPlanner();drawFavorites();drawInsights();status('pantryStatus','Pantry changes saved on this device. '+quantityReviewNotice());selectRecipeMode('online');stats();$('recipeSaveNotice').hidden=false;updateRecipeSaveNotice();navigate('recipes');
};
function providerChanged(){$('provider').value='demo';status('privacy','Offline curated recipe mode. General food photo AI is not included; receipt text recognition is available in Scan.');controls()}
$('provider').onchange=()=>{if($('provider').value==='claude'&&(!cloud||!confirm('Enable paid cloud requests for this session?')))$('provider').value='demo';providerChanged()};
function selectPhoto(input){if(photoUrl)URL.revokeObjectURL(photoUrl);chosenPhoto=input.files[0]||null;const other=input===$('photo')?$('camera'):$('photo');other.value='';if(chosenPhoto){photoUrl=URL.createObjectURL(chosenPhoto);$('preview').src=photoUrl;$('preview').hidden=false}else{$('preview').hidden=true;photoUrl=null}lastPrediction=null;drawEvaluation();drawCandidates();controls()}
$('photo').onchange=()=>selectPhoto($('photo'));
$('camera').onchange=()=>selectPhoto($('camera'));
function drawCandidates(){
 const box=$('candidates');box.replaceChildren();
 if(candidates.length)box.append(el('h3','Review proposed ingredients'));
 candidates.forEach((c,n)=>{const row=el('div',undefined,'candidate'),check=el('input'),wrap=el('div'),name=el('input');check.type='checkbox';check.checked=c.selected;check.setAttribute('aria-label','Select candidate '+(n+1));check.onchange=()=>{c.selected=check.checked;controls()};name.value=c.name;name.maxLength=80;name.setAttribute('aria-label','Candidate name '+(n+1));name.oninput=()=>{c.name=name.value;saveScanInbox()};wrap.append(name,el('p',c.confidence+' confidence | '+(c.recorded||scanRecorded)+' | '+c.location+' | '+c.visual_evidence,'muted'));if(c.barcode){wrap.append(productCard(c),barcodeQuantityControl(c));const duplicate=duplicateDraft(c);if(duplicate)wrap.append(duplicateControl(c,duplicate))}if(c.location==='Grocery receipt')wrap.append(receiptReviewFields(c));else if(!c.barcode&&(c.purchase_date||c.quantity!=null))wrap.append(el('p','Receipt evidence: '+(c.purchase_date||'date unknown')+' | '+(c.quantity==null?'quantity unknown':c.quantity+' '+c.unit)+' — verify before saving.','notice'));const dismiss=el('button','Dismiss','subtle dismiss');dismiss.type='button';dismiss.onclick=()=>{candidates=candidates.filter(x=>x!==c);saveScanInbox();drawCandidates()};row.append(check,wrap,dismiss);box.append(row)});
 $('approve').hidden=!candidates.length;$('selectReceiptCandidates').hidden=!candidates.some(c=>c.location==='Grocery receipt');saveScanInbox();controls()
}
$('approve').onclick=()=>{
 if(busy)return;let count=0,duplicates=0;const remaining=[];
 for(const c of candidates){if(!c.selected){remaining.push(c);continue}const name=c.name.trim();
 if(!name||/^Barcode \d+$/.test(name)||draft.length>=30){c.selected=false;remaining.push(c);continue}
 if(duplicateDraft(c)){duplicates++;c.selected=false;remaining.push(c);continue}
 const added={...newItem(name),recorded:c.purchase_date||c.recorded||scanRecorded};if(c.purchase_date){added.basis='purchase';added.verified=false}if(c.quantity!=null&&c.quantity!==''){Object.assign(added,normalizeDraftQuantity({quantity:c.quantity,unit:c.unit}))}if(c.barcode){added.barcode=c.barcode;const suggestion=storageSuggestion(name,c.product);added.storageType=suggestion.type;added.storageLocation=suggestion.location;if(suggestion.location==='freezer'||suggestion.location==='pantry')added.basis='manual';if(matchingProduct(c.barcode,c.product)){added.product=c.product;added.productConfirmed=nameKey(name)===nameKey(c.product.name);added.productVerifiedAt=c.productCachedAt||Date.now()}}draft.push(added);count++;
 }
 if(!store('snapdish-pending-draft-v8',draft)){drawDraft();status('scanStatus','Could not persist pending pantry review. Scan memory retained.');return}candidates=remaining;saveScanInbox();$('pantryFilter').value='all';drawDraft();drawCandidates();
 status('scanStatus',count+' ingredient(s) moved to pantry review. '+(duplicates?duplicates+' already in pantry; use the quantity update in scan review or dismiss the duplicate. ':'')+'Confirm dates and save before recipe use.');
 if(count){navigate('pantry');status('pantryStatus',count+' ingredient(s) transferred. They are visible in the pantry list as pending save. Review storage details and save to make them available for recipes.');}
};
function metric(entry){metrics.unshift({time:new Date().toISOString(),...entry});metrics=metrics.slice(0,200);store('snapdish-metrics-v3',metrics);drawMetrics()}
function drawMetrics(){const total=metrics.length,success=metrics.filter(m=>m.ok).length;$('requests').textContent=total;$('successes').textContent=success;$('failures').textContent=total-success;$('latency').textContent=total?(metrics.reduce((a,m)=>a+(Number(m.elapsed)||0),0)/total/1000).toFixed(1)+'s':'-';const l=$('log');l.replaceChildren();for(const m of metrics.slice(0,10)){l.append(el('p',new Date(m.time).toLocaleString()+' | '+m.kind+' | '+m.mode+' | '+(m.ok?'Completed':'Failed')+' | '+(m.elapsed/1000).toFixed(1)+'s | attempts: '+(m.attempts??'-')+' | candidates: '+(m.candidates??'-')+' | duplicates: '+(m.duplicates??'-'),'log-row'))}}
$('export').onclick=()=>{const keys=['time','kind','mode','ok','elapsed','attempts','candidates','duplicates'];const csv=[keys.join(','),...metrics.map(m=>keys.map(k=>JSON.stringify(m[k]??'')).join(','))].join('\n');const u=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));const a=el('a');a.href=u;a.download='snapdish-evaluation.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)};
$('resetMetrics').onclick=()=>{if(confirm('Clear only the evaluation history?')){metrics=[];store('snapdish-metrics-v3',metrics);drawMetrics()}};
async function request(kind,payload){
 const mode=$('provider').value,t=performance.now();
 try{const r=await fetch('/api/'+kind,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,provider:mode})});const d=await r.json();if(!r.ok)throw Error(d.error||'Request failed');metric({kind,mode,ok:true,elapsed:Math.round(performance.now()-t),attempts:d.attempts,candidates:d.items?.length,duplicates:d.duplicates});return d}catch(e){metric({kind,mode,ok:false,elapsed:Math.round(performance.now()-t)});throw e}
}
const regions={whole:[[0,0,1,1]],left:[[0,0,.55,1]],right:[[.45,0,.55,1]],top:[[0,0,1,.55]],bottom:[[0,.45,1,.55]],quadrants:[[0,0,.55,.55],[.45,0,.55,.55],[0,.45,.55,.55],[.45,.45,.55,.55]]};
function crop(image,r){const [x,y,w,h]=r,W=image.naturalWidth,H=image.naturalHeight,scale=Math.min(1,1400/Math.max(W*w,H*h)),c=el('canvas');c.width=Math.max(1,Math.round(W*w*scale));c.height=Math.max(1,Math.round(H*h*scale));c.getContext('2d').drawImage(image,W*x,H*y,W*w,H*h,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.85).split(',')[1]}
$('scan').onclick=async()=>{const f=chosenPhoto;if(!f||f.size>12*1024*1024||!['image/jpeg','image/png','image/webp'].includes(f.type))return status('scanStatus','Choose JPEG, PNG or WebP under 12 MB.');scanRecorded=day();busy=true;controls();lastPrediction=null;drawEvaluation();drawCandidates();const latest=[];let failed=0,seen=new Set(),duplicates=0;try{const im=new Image();im.src=photoUrl;await im.decode();const rs=regions[$('region').value];for(let i=0;i<rs.length;i++){status('scanStatus','Analyzing region '+(i+1)+' of '+rs.length+'; local inference may take a few minutes.');try{const d=await request('scan',{mediaType:'image/jpeg',data:crop(im,rs[i])});duplicates+=d.duplicates||0;for(const c of d.items){const key=nameKey(c.name);if(seen.has(key)){duplicates++;continue}seen.add(key);latest.push({...c,recorded:scanRecorded,selected:false,location:(rs.length>1?'Region '+(i+1)+' / ':'')+c.location})}}catch(e){failed++;status('scanStatus',e.message);if(rs.length===1)throw e}}capturePrediction(latest,failed);const skipped=mergeScanInbox(latest);drawCandidates();status('scanStatus',latest.length+' candidates; '+(skipped?skipped+' already pending or inbox full. ':'')+duplicates+' duplicate entries removed across results. '+(failed?'Partial scan: '+failed+' region(s) failed. ':'')+'Candidates saved in local scan memory. Review and approve before adding to active pantry.')}catch(e){status('scanStatus',e.message)}finally{busy=false;controls()}};
function eligiblePantry(){
 const exclusions=$('restrictions').value.split(',').map(nameKey).filter(Boolean);
 return pantry.filter(i=>(!i.hold&&i.quantity!==0&&(!i.date||i.date>day()))&&!exclusions.some(x=>nameKey(i.name).includes(x)));
}
function updateRecipeSaveNotice(){
 const ready=eligiblePantry().length,held=pantry.filter(i=>pantryState(i)==='review').length;
 if(!ready)$('recommendPantry').checked=false;
 $('recipeSaveText').textContent=pantry.length+' active ingredient(s) saved. '+ready+' available for recipe matching. '+(held?held+' still need storage review. ':'')+quantityReviewNotice()+(ready?'Choose a cuisine or enable pantry recommendations below.':'You can browse online recipes now; review storage details before using saved ingredients for pantry matching.');
 $('recipeSaveReview').hidden=!held;
}
function drawCoverage(){
 updateRecipeSaveNotice();
 const eligible=eligiblePantry(),used=new Set(recipeCollection.flatMap(m=>m.ingredients.map(i=>nameKey(i.name))));
 const chips=$('pantryChips');chips.replaceChildren();
 for(const i of eligible){const matched=used.has(nameKey(i.name));chips.append(el('span',(matched?'Used: ':'')+i.name,matched?'chip covered':'chip'))}
 const excluded=pantry.length-eligible.length, covered=eligible.filter(i=>used.has(nameKey(i.name))).length;
 $('recipeReviewLink').hidden=eligible.length>0;status('coverageStatus',eligible.length?'Across recipes: '+covered+' of '+eligible.length+' eligible ingredients used. '+(excluded?excluded+' on hold or excluded by dates or filters. ':'')+'Unused ingredients may not fit a practical dish.':'No eligible saved ingredients. Review the pantry.');
}
function recipeCard(m){
 const card=el('article',undefined,'meal'),heading=el('h3',m.title),meta=el('p',m.servings+' serving(s) | Estimated prep '+m.preparation_minutes+' min | Cook '+m.cooking_minutes+' min | Total '+(m.preparation_minutes+m.cooking_minutes)+' min','recipe-meta');
 const preview=el('p',m.ingredients.map(i=>i.name).join(', '),'recipe-preview');
 const detail=el('details',undefined,'recipe-detail'),summary=el('summary','View full recipe');
 const ingredients=el('ul',undefined,'recipe-ingredients');m.ingredients.forEach(i=>ingredients.append(el('li',i.quantity+' - '+i.name)));
 const steps=el('ol');m.steps.forEach(s=>steps.append(el('li',s)));
 const used=new Set(m.ingredients.map(i=>nameKey(i.name))),unused=eligiblePantry().filter(i=>!used.has(nameKey(i.name)));
 detail.append(summary,el('h4','Ingredients ('+m.ingredients.length+')'),ingredients,el('h4','Step-by-step cooking instructions'),steps);
 if(unused.length)detail.append(el('p','Other eligible pantry ingredients not used: '+unused.map(i=>i.name).join(', '),'muted'));
 const caution=el('p','Verify cooking temperatures, labels and storage history. Refrigerate perishable leftovers promptly; do not store them at room temperature. ','notice');
 const source=el('a','USDA leftover guidance');source.href='https://ask.fsis.usda.gov/article/How-do-I-handle-leftovers-safely';source.target='_blank';source.rel='noopener noreferrer';caution.append(source);detail.append(caution);
 detail.addEventListener('toggle',()=>{summary.textContent=detail.open?'Hide full recipe':'View full recipe'});
 card.append(heading,meta,el('p','Uses '+m.ingredients.length+' pantry ingredient(s)','muted'),preview,priorityMark(m),favoriteControl(m),recommendationReason(m),quickWeekPlan(m,ingredients,false),detail);
 return card;
}
function contextKey(){return JSON.stringify({taste:tasteKey(),provider:$('provider').value,pantry,preferences:prefs(),exclusions:$('restrictions').value.trim()})}
function resetRecipes(){
 recipeCollection=[];recipeBatch=0;recipeContext='';$('mealCount').textContent='0';$('meals').replaceChildren(el('p','Select Find recipes to browse your meals.','muted'));$('moreRecipes').hidden=true;drawCoverage();controls();
}
$('restrictions').oninput=resetRecipes;
async function findRecipes(append){
 if(busy)return;
 const eligible=eligiblePantry();if(!eligible.length){status('planStatus','No eligible ingredients. Confirm your pantry first.');return}
 const ctx=contextKey();
 if(!append||ctx!==recipeContext){resetRecipes();recipeContext=ctx}
 const target=Math.min(12,append?recipeCollection.length+3:Number($('recipeTarget').value));
 busy=true;controls();$('moreRecipes').disabled=true;if(!recipeCollection.length)$('meals').replaceChildren();
 navigate('recipes');
 let failures=0,attempts=0,lastError='';
 const maxBatches=Math.min(6,Math.ceil((target-recipeCollection.length)/3)+1);
 try{
  while(recipeCollection.length<target&&attempts<maxBatches){
   attempts++;status('planStatus','Discovering recipes: '+recipeCollection.length+' of '+target+' options found. Batch '+attempts+' of up to '+maxBatches+'...');
   const used=new Set(recipeCollection.flatMap(m=>m.ingredients.map(i=>nameKey(i.name))));
   const focus=eligible.filter(i=>!used.has(nameKey(i.name))).sort((a,b)=>prefs().prioritizeSoon?(a.date||'9999').localeCompare(b.date||'9999'):0).map(i=>i.name);
   try{
    const d=await request('plan',{inventory:pantry,confirmed:true,restrictions:$('restrictions').value,prior_titles:recipeCollection.map(m=>m.title),focus_ingredients:focus,batch:recipeBatch++,preferences:{maxMinutes:Number(prefs().maxTime),simple:prefs().mealStyle==='simple',servings:Number(prefs().usualServings)}});
    if(!d.meals.length)break;
    for(const m of d.meals.filter(m=>passesPreferences(m)).sort(rankRecipes)){
     if(recipeCollection.length>=target)break;
     if(recipeCollection.some(x=>nameKey(x.title)===nameKey(m.title)))continue;
     recipeCollection.push(m);
    }
    recipeCollection.sort(rankRecipes);$('meals').replaceChildren(...recipeCollection.map(recipeCard));$('mealCount').textContent=recipeCollection.length;drawCoverage();
   }catch(e){failures++;lastError=e.message;if(/unreachable|timed out|HTTP|disabled/i.test(lastError))break}
  }
  if(recipeCollection.length){
   status('planStatus',recipeCollection.length+' recipe option(s) available. Expand any card for the complete recipe. '+(recipeCollection.length<target?'The offline library has fewer complete matches than requested. ':'')+(failures?failures+' batch(es) could not be loaded. ':''));
  }else status('planStatus',lastError||'No complete matches in the offline library. Explore cuisines to see recipes with missing ingredients.');
  $('moreRecipes').hidden=recipeCollection.length===0||recipeCollection.length>=12;
 }finally{busy=false;$('moreRecipes').disabled=false;controls()}
}
$('generate').onclick=()=>findRecipes(false);
$('moreRecipes').onclick=()=>findRecipes(true);
function scaleQuantity(q,ratio){
 if(ratio===1)return q;
 const fractions={'\u00bd':'1/2','\u00bc':'1/4','\u00be':'3/4','\u2153':'1/3','\u2154':'2/3','\u215b':'1/8','\u215c':'3/8','\u215d':'5/8','\u215e':'7/8'};
 const normalized=q.replace(/[\u00bd\u00bc\u00be\u2153\u2154\u215b-\u215e]/g,c=>' '+fractions[c]).trim();
 const m=normalized.match(/^(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)(?=\s|[a-zA-Z]|$)(.*)$/);
 if(!m||/^\s*[-–—/]|^\s*to\b/i.test(m[2])||/\d/.test(m[2]))return q+' (check manually)';
 const amount=m[1].split(/\s+/).reduce((n,x)=>{const [a,b]=x.split('/').map(Number);return n+(b?a/b:a)},0);
 if(!Number.isFinite(amount))return q+' (check manually)';
 return String(Math.round(amount*ratio*1000)/1000)+m[2];
}
function portionControl(ingredients,list,known,hasMatch=false,meal=null,weekOnly=false){
 const wrap=el('div',undefined,'portion-box'),base=el('input'),target=el('input');
 for(const x of [base,target]){x.type='number';x.min='1';x.max='24';x.step='1'}
 base.value=known?String(known):'';base.placeholder='From original source';target.value=prefs().usualServings;if(known)base.readOnly=true;
 const note=el('p',undefined,'muted');
 const draw=()=>{const b=Number(base.value),t=Number(target.value),valid=Number.isInteger(b)&&b>=1&&b<=24&&Number.isInteger(t)&&t>=1&&t<=24;
 list.replaceChildren(...ingredients.map(i=>el('li',(i.original?(valid&&t!==b&&i.quantity!=='Not specified'&&i.original.startsWith(i.quantity)?scaleQuantity(i.quantity,t/b)+i.original.slice(i.quantity.length):i.original):(valid?scaleQuantity(i.quantity,t/b):i.quantity)+' - '+i.name)+(hasMatch?(i.inPantry?' (in pantry)':' (not matched)'):''))));
 note.textContent=valid?'Quantities scaled from '+b+' to '+t+' servings. Check unscaled measures, cooking times and amounts mentioned in original steps.':'Source does not supply servings. Enter the original recipe yield after checking its source to enable portion scaling.'};
 base.oninput=target.oninput=draw;
 wrap.append(field('Original servings',base),field('Servings to cook',target),note);if(meal)wrap.append(planAddControl(meal,base,target,weekOnly));draw();return wrap;
}
function quickWeekPlan(m,list,hasMatch){
 const wrap=el('div',undefined,'quick-week-plan'),button=el('button','Add to seven-day meal plan','primary'),panel=portionControl(m.ingredients,list,m.servings,hasMatch,m,true);
 button.type='button';button.setAttribute('aria-expanded','false');panel.hidden=true;
 button.onclick=()=>{panel.hidden=!panel.hidden;if(!panel.hidden)panel.children[panel.children.length-1]?.refreshWeekSlot?.();button.setAttribute('aria-expanded',String(!panel.hidden));button.textContent=panel.hidden?'Add to seven-day meal plan':'Close meal plan options';};
 wrap.append(button,panel);return wrap;
}
function onlineLink(label,url){const a=el('a',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a}
function onlineCard(m,plannedDate=''){
 const card=el('article',undefined,'meal online-meal'),live=m.sourceProvider==='Forkue';
 if(m.image){const img=el('img');img.src=m.image;img.alt='Recipe photo: '+m.title;img.loading='lazy';img.referrerPolicy='no-referrer';card.append(img);if(m.imageCredit)card.append(el('p',m.imageCredit+' · CC BY 4.0','muted'))}
 card.append(el('p',m.cuisine+' | '+m.category,'recipe-meta'),el('h3',m.title),el('p',m.matched+' of '+m.ingredients.length+' ingredients matched | '+m.missing+' not matched','recipe-meta'));
 const detail=el('details',undefined,'recipe-detail'),sum=el('summary','View recipe details'),list=el('ul',undefined,'recipe-ingredients');
 detail.append(sum);if(m.description)detail.append(el('p',m.description));detail.append(el('h4','Ingredients and quantities'),list,el('h4','Cooking instructions'));
 if(live){detail.append(el('p','The original method is hosted by the publisher. Check cooking instructions and amounts before preparing.','muted'),onlineLink('Read full cooking steps on Forkue',m.source));
 const embed=el('button','Show original recipe here','secondary');embed.type='button';embed.onclick=()=>{const iframe=el('iframe');iframe.src=m.embed;iframe.title='Original recipe by Forkue: '+m.title;iframe.loading='lazy';iframe.referrerPolicy='no-referrer';iframe.setAttribute('sandbox','allow-scripts allow-same-origin allow-popups');iframe.className='recipe-embed';embed.replaceWith(iframe)};
 detail.append(embed,el('p','Recipe by Forkue · CC BY 4.0. Ingredient matching and portions adapted by SnapDish.','muted'),onlineLink('CC BY 4.0 license','https://creativecommons.org/licenses/by/4.0/'))}
 else{const steps=el('ol');(m.steps||String(m.instructions||'').split(/\r?\n+/)).forEach(line=>steps.append(el('li',line)));detail.append(steps,el('p','Source: SnapDish original curated recipe library.','muted'))}
 detail.append(el('p','Check allergens, ingredients, storage history and safe cooking temperatures. Ingredient matching is approximate, not a safety or allergy guarantee.','notice'));
 detail.addEventListener('toggle',()=>{sum.textContent=detail.open?'Hide recipe details':'View recipe details'});
 const time=recipeTime(m);card.append(favoriteControl(m),recommendationReason(m),el('p',(time===null?'Time not listed':'Total '+time+' min')+' | '+(m.servings?m.servings+' servings':'Yield not listed')+' | '+(live?'Online · Forkue':'Offline fallback'),'recipe-meta'),...(plannedDate?[el('p','Ingredient matching for '+plannedDate+'. Verify amounts and storage before cooking.','muted')]:[priorityMark(m),quickWeekPlan(m,list,true)]),detail);if(plannedDate){const b=Number(m.servings),t=Number(prefs().usualServings),valid=Number.isInteger(b)&&b>=1&&b<=24&&Number.isInteger(t)&&t>=1&&t<=24;list.replaceChildren(...m.ingredients.map(i=>el('li',(i.original?(valid&&t!==b&&i.quantity!=='Not specified'&&i.original.startsWith(i.quantity)?scaleQuantity(i.quantity,t/b)+i.original.slice(i.quantity.length):i.original):(valid?scaleQuantity(i.quantity,t/b):i.quantity)+' - '+i.name)+' '+(i.inPantry?'(matched for planned day)':'(buy or review)'))));}return card;
}
let onlinePage=0,onlineContext='',onlineBusy=false;
function resetOnline(){onlinePage=0;onlineContext='';$('onlineMeals').replaceChildren();$('onlineMore').hidden=true;status('onlineStatus','Choose a cuisine or search for a dish.')}
async function browseOnline(more=false){
 if(onlineBusy)return;
 if($('recommendPantry').checked&&!eligiblePantry().length){status('onlineStatus','Save at least one eligible pantry ingredient, or turn off pantry recommendations.');return}
 const ctx=JSON.stringify({cuisine:$('cuisine').value,query:$('dishQuery').value.trim(),recommend:$('recommendPantry').checked,inventory:pantry,restrictions:$('restrictions').value});
 if(!more||ctx!==onlineContext){resetOnline();onlineContext=ctx}
 onlineBusy=true;$('searchOnline').disabled=$('onlineMore').disabled=true;
 const page=onlinePage+1;status('onlineStatus','Loading recipe page '+page+' from the online recipe database...');
 try{
  const r=await fetch('/api/online-recipes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...JSON.parse(ctx),page})});
  const d=await r.json();if(!r.ok)throw Error(d.error||'Recipe search failed.');
  if(ctx!==onlineContext)return;
  onlinePage=page;const filtered=d.recipes.filter(m=>passesPreferences(m)).sort(rankRecipes);for(const m of filtered)$('onlineMeals').append(onlineCard(m));
  $('onlineMore').hidden=!d.hasMore;
  status('onlineStatus',(d.fallbackReason?'Online unavailable: '+d.fallbackReason+' Showing offline fallback. ':'Online results from Forkue. ')+'Page '+page+' | '+filtered.length+' matching filter(s) on this page; '+d.total+' total source results before exclusions. Ranked by use-soon ingredients, pantry matches and your taste preferences within each page. Times are planning estimates. '+(d.partialFailures?d.partialFailures+' details unavailable. ':'')+(filtered.length?'Expand a recipe for full instructions.':'Try another cuisine or dish, or load more if available.'));
 }catch(e){status('onlineStatus',e.message)}finally{onlineBusy=false;$('searchOnline').disabled=$('onlineMore').disabled=false}
}
$('searchOnline').onclick=()=>browseOnline();
$('onlineMore').onclick=()=>browseOnline(true);
$('cuisine').onchange=resetOnline;$('dishQuery').oninput=resetOnline;$('recommendPantry').onchange=resetOnline;
$('restrictions').oninput=()=>{resetRecipes();resetOnline();drawPlanner();drawFavorites()};
const preferenceDefaults={maxTime:'0',mealStyle:'any',maxMissing:'99',usualServings:'2',prioritizeSoon:true,unknownTime:false,preferredCuisine:'Any',secondCuisine:'Any'};
const preferenceIds=Object.keys(preferenceDefaults);
function prefs(){return Object.fromEntries(preferenceIds.map(k=>[k,typeof preferenceDefaults[k]==='boolean'?$(k).checked:$(k).value||preferenceDefaults[k]]))}
function setupPreferences(){
 const saved={...preferenceDefaults,...read('snapdish-preferences-v6',{})};
 for(const k of preferenceIds){const e=$(k);if(typeof preferenceDefaults[k]==='boolean')e.checked=!!saved[k];else e.value=String(saved[k]);e.onchange=()=>{store('snapdish-preferences-v6',prefs());resetRecipes();resetOnline();drawFavorites();historyStatus()}}
}
function canonicalIngredient(s){return nameKey(s).replace(/\s+/g,' ').replace(/\b(eggs|carrots|onions|tomatoes|potatoes|tortillas|lemons|limes)\b/g,x=>({eggs:'egg',carrots:'carrot',onions:'onion',tomatoes:'tomato',potatoes:'potato',tortillas:'tortilla',lemons:'lemon',limes:'lime'}[x])).replace(/^(fresh |baby |large |small )/,'')}
function matchIngredient(a,b){return canonicalIngredient(a)===canonicalIngredient(b)}
function recipeTime(m){if(Number.isFinite(m.total_minutes))return m.total_minutes;return Number.isFinite(m.preparation_minutes)&&Number.isFinite(m.cooking_minutes)?m.preparation_minutes+m.cooking_minutes:null}
function soonMatches(m){return eligiblePantry().filter(p=>p.date&&p.date<=addDays(day(),3)&&m.ingredients.some(i=>matchIngredient(p.name,i.name)))}
function stockForDate(date,stock=eligiblePantry()){return stock.filter(i=>!i.date||i.date>date)}
function missingCount(m,stock=eligiblePantry()){return m.ingredients.filter(i=>!stock.some(p=>matchIngredient(p.name,i.name))).length}
function passesPreferences(m,stock=eligiblePantry()){
 const p=prefs(),time=recipeTime(m);
 return !recipeExcluded(m)&&(!Number(p.maxTime)||(time===null?p.unknownTime:time<=Number(p.maxTime)))&&(p.mealStyle!=='simple'||m.ingredients.length<=6)&&missingCount(m,stock)<=Number(p.maxMissing)
}
function rankRecipes(a,b){
 const p=prefs();return (p.prioritizeSoon?soonMatches(b).length-soonMatches(a).length:0)||missingCount(a)-missingCount(b)||(personalizationScore(b)-personalizationScore(a))||(recipeTime(a)??999)-(recipeTime(b)??999)||a.title.localeCompare(b.title)
}
function priorityMark(m){const soon=soonMatches(m);return soon.length?el('p','Use soon: '+soon.map(i=>i.name).join(', ')+' (review dates, not safety guarantees)','priority-mark'):el('p','No matched ingredients due for review within 3 days.','muted')}
const validDay=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&addDays(s,0)===s;
function mondayOf(date){if(!validDay(date))return '';const weekday=new Date(date+'T00:00:00Z').getUTCDay();return addDays(date,-((weekday+6)%7))}
function planningWeek(){return mondayOf($('planStart').value)||mondayOf(day())}
function nextOpenDay(start,entries=mealPlan,today=day()){
 for(let n=0;n<7;n++){const d=addDays(start,n);if(d>=today&&!entries.some(p=>p.date===d))return d}return '';
}
function preferredWeek(saved,today,entries){
 const current=mondayOf(today),stored=mondayOf(saved);
 if(stored&&addDays(stored,6)>=today)return stored;
 if(entries.some(m=>m.date>=today&&m.date<=addDays(current,6)))return current;
 return today===current?current:addDays(current,7);
}

let mealPlan=kitchenSnapshot?.mealPlan??read('snapdish-plan-v6',[]),shoppingChecked=read('snapdish-shopping-v6',{});
if(!Array.isArray(mealPlan))mealPlan=[];
mealPlan=mealPlan.filter(m=>m&&validDay(m.date)&&typeof m.title==='string'&&Array.isArray(m.ingredients)&&typeof m.id==='string').slice(0,100);
if(!shoppingChecked||typeof shoppingChecked!=='object'||Array.isArray(shoppingChecked))shoppingChecked={};
function visiblePlan(){const start=planningWeek();return mealPlan.filter(m=>m.date>=start&&m.date<=addDays(start,6))}
function persistPlan(){shoppingChecked={};store('snapdish-shopping-v6',shoppingChecked);const ok=persistKitchen(pantry,mealPlan,usageLog);drawPlanner();status('plannerStatus',ok?'Meal plan updated. Shopping checklist recalculated.':'Updated for this session only; browser storage unavailable.')}
let latestPlannedId='';
function addToPlan(m,selectedDate,portions,ratio){
 if(!validDay(selectedDate)||selectedDate<day())return {error:'Choose today or a future cooking date.'};
 const existing=mealPlan.find(p=>!p.cooked&&p.date===selectedDate&&p.title===m.title&&p.source===(m.source||'')&&p.portions===portions);
 if(existing)return {entry:existing,already:true};
 if(mealPlan.some(p=>p.date===selectedDate))return {error:'That day already has a meal. Choose another day.'};
 if(mealPlan.length>=100)return {error:'Plan limit reached. Remove older meals.'};
 const id=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,9);
 const entry={id,date:selectedDate,title:m.title,portions,ingredients:m.ingredients.map(i=>({name:i.name,quantity:scaleQuantity(i.quantity,ratio)})),instructions:m.instructions||'',steps:m.steps||[],source:m.source||'',cuisine:m.cuisine||'Local recipe'};
 const next=[...mealPlan,entry];
 if(!persistKitchen(pantry,next,usageLog))return {error:'Browser storage is unavailable. Your meal was not saved. Please try again.'};
 mealPlan=next;shoppingChecked={};store('snapdish-shopping-v6',shoppingChecked);
 return {entry,already:false};
}
function planAddControl(m,base,target,weekOnly=false){
 const wrap=el('div',undefined,'plan-add'),date=el('input'),btn=el('button','Add to meal plan','secondary'),note=el('p','','muted');
 date.type='date';date.min=day();date.value=$('planStart').value>=day()?$('planStart').value:day();btn.type='button';note.setAttribute('role','status');
 function refresh(){if(!weekOnly)return;const start=planningWeek(),next=nextOpenDay(start);date.min=start;date.max=addDays(start,6);date.readOnly=true;date.value=next;btn.disabled=!next;note.textContent=next?'Automatically selected the next open day in this Monday-Sunday week.':'This week has no open future days. Choose Next week in Plan.';}
 wrap.refreshWeekSlot=refresh;
 if(weekOnly)refresh();
 btn.onclick=()=>{
  if(btn.disabled&&!weekOnly)return;
  const b=Number(base.value),t=Number(target.value),valid=Number.isInteger(b)&&b>=1&&b<=24&&Number.isInteger(t)&&t>=1&&t<=24;
  if(!valid&&(base.value!==''||base.readOnly)){note.textContent='Enter valid servings from 1 to 24.';return}
  let chosen=date.value,weekStart=planningWeek();
  if(weekOnly){
   const prior=mealPlan.find(p=>p.date>=weekStart&&p.date<=addDays(weekStart,6)&&p.title===m.title&&p.source===(m.source||''));
   if(prior){note.textContent='Already in your meal plan: '+prior.title+' on '+prior.date+'.';status('plannerStatus',note.textContent);navigate('planner');return}
   chosen=nextOpenDay(weekStart);if(!chosen){refresh();return}date.value=chosen;
  }
  btn.disabled=true;const result=addToPlan(m,chosen,valid?t:null,valid?t/b:1);btn.disabled=false;
  if(result.error){note.textContent=result.error;return}
  latestPlannedId=result.entry.id;const start=weekOnly?weekStart:mondayOf(result.entry.date);$('planStart').value=start;store('snapdish-plan-start-v12',start);
  const message=(result.already?'Already in your meal plan: ':'Meal added successfully: ')+result.entry.title+' - '+(result.entry.portions?result.entry.portions+' servings':'original quantities')+' on '+result.entry.date+'.';
  note.textContent=message;status('plannerStatus',message);navigate('planner');
 };
 wrap.append(field(weekOnly?'Automatically assigned day':'Plan for date',date),btn,note);return wrap
}
function amountParts(s){
 const fractions={'¼':'1/4','½':'1/2','¾':'3/4','⅓':'1/3','⅔':'2/3','⅛':'1/8','⅜':'3/8','⅝':'5/8','⅞':'7/8'};
 const normalized=String(s??'').replace(/[¼½¾⅓⅔⅛⅜⅝⅞]/g,x=>' '+fractions[x]).trim();
 const m=normalized.match(/^(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?|\.\d+)\s*([a-zA-Z ]*)$/);if(!m)return null;
 const terms=m[1].split(/\s+/),numbers=terms.map(x=>{const [a,b]=x.split('/').map(Number);return b===undefined?a:b>0?a/b:NaN});
 const amount=numbers.reduce((a,b)=>a+b,0),unit=unitNorm(m[2]);return Number.isFinite(amount)&&amount>=0&&unit?{amount,unit}:null;
}
function shoppingUnit(u){const n=unitNorm(u);return ['g','kg','oz','lb'].includes(n)?'g':['ml','l'].includes(n)?'ml':n}
function shoppingAmount(amount,unit){return String(roundAmount(amount))+' '+unit}
function summarizeAmounts(quantities){
 const grouped=new Map(),other=[];for(const qty of quantities){const p=amountParts(qty);if(!p){other.push(qty||'Amount not specified');continue}const u=shoppingUnit(p.unit),n=convertAmount(p.amount,p.unit,u);grouped.set(u,(grouped.get(u)||0)+n)}
 return [...Array.from(grouped,([unit,n])=>shoppingAmount(n,unit)),...other].join(' + ');
}
function buildShopping(entries,available=eligiblePantry()){
 const groups=new Map(),exclusions=$('restrictions').value.split(',').map(nameKey).filter(Boolean);
 for(const m of entries.filter(m=>!m.cooked)){for(const i of m.ingredients){
  const key=canonicalIngredient(i.name);let g=groups.get(key);
  if(!g){g={key,name:i.name,quantities:[],meals:[],requirements:[],excluded:false};groups.set(key,g)}
  g.excluded=g.excluded||exclusions.some(x=>nameKey(i.name).includes(x));g.quantities.push(i.quantity);g.meals.push(m.title);g.requirements.push({date:m.date,quantity:i.quantity});
 }}
 return [...groups.values()].map(g=>{
  const matches=available.filter(p=>matchIngredient(p.name,g.name)&&!p.hold&&p.quantity!==0&&(!p.date||p.date>day()));
  const measures=new Map(),reasons=new Set();let unknown=0;
  if(g.excluded)reasons.add('Excluded ingredient — revise the plan before buying.');
  for(const req of g.requirements){
   const part=amountParts(req.quantity);if(!part||!validDay(req.date)){unknown++;reasons.add('Recipe amount or cooking date needs review.');continue}
   const unit=shoppingUnit(part.unit),amount=convertAmount(part.amount,part.unit,unit);
   if(!measures.has(unit))measures.set(unit,[]);
   measures.get(unit).push({date:req.date,amount});
  }
  const totals=[];
  if(!g.excluded)for(const [unit,demands] of measures){
   const lots=matches.filter(p=>knownStock(p)&&shoppingUnit(p.unit)===unit).map(p=>({date:p.date||'',remaining:convertAmount(p.quantity,p.unit,unit)})).sort((a,b)=>(a.date||'9999-12-31').localeCompare(b.date||'9999-12-31'));
   let required=0,fromPantry=0,short=0;
   for(const demand of demands.sort((a,b)=>a.date.localeCompare(b.date))){
    required+=demand.amount;let need=demand.amount;
    const date=demand.date<day()?day():demand.date;
    for(const lot of lots){if(lot.date&&lot.date<=date)continue;const take=Math.min(need,lot.remaining);lot.remaining-=take;need-=take;fromPantry+=take;if(need<=1e-9)break}
    short+=Math.max(0,need);
    if(need>1e-9&&matches.some(p=>(!p.date||p.date>date)&&(!knownStock(p)||shoppingUnit(p.unit)!==unit)))reasons.add('Some saved stock has unknown or incompatible quantities; check before purchasing.');
   }
   totals.push({unit,required:roundAmount(required),fromPantry:roundAmount(fromPantry),short:roundAmount(short)});
  }
  const shortfalls=totals.filter(t=>t.short>0),shortText=shortfalls.map(t=>shoppingAmount(t.short,t.unit)).join(' + ');
  const classification=reasons.size?'review':shortfalls.length?'buy':'covered';
  const quantityStatus=g.excluded?'Excluded ingredient; do not buy until you revise the plan.':[
   ...totals.map(t=>'Need '+shoppingAmount(t.required,t.unit)+' | from pantry '+shoppingAmount(t.fromPantry,t.unit)+' | '+(t.short?'measured shortfall '+shoppingAmount(t.short,t.unit):'covered')),
   ...reasons
  ].join('; ')||'Amounts need review.';
  const action=classification==='buy'?'Buy '+shortText:classification==='covered'?'Covered by recorded pantry':g.excluded?'Review exclusion':shortText?'Review measured shortfall '+shortText:'Check quantities';
  return {...g,total:summarizeAmounts(g.quantities),meals:[...new Set(g.meals)],totals,unknown,shortfalls,classification,needsReview:classification!=='covered',quantityStatus,action}
 }).sort((a,b)=>['buy','review','covered'].indexOf(a.classification)-['buy','review','covered'].indexOf(b.classification)||a.name.localeCompare(b.name))
}
function listKey(g){return JSON.stringify([g.key,g.total,g.classification,g.quantityStatus,$('planStart').value])}
function shoppingStatus(groups){
 return groups.filter(g=>g.classification==='buy').length+' to buy | '+groups.filter(g=>g.classification==='review').length+' to review | '+groups.filter(g=>g.classification==='covered').length+' covered | '+groups.filter(g=>g.classification!=='covered'&&shoppingChecked[listKey(g)]).length+' checked. Verify actual stock and storage before shopping.';
}
function drawShopping(){
 const groups=buildShopping(visiblePlan()),containers={buy:$('shoppingMissing'),review:$('shoppingReview'),covered:$('shoppingHave')};for(const box of Object.values(containers))box.replaceChildren();
 for(const g of groups){
  const body=el('span');body.append(el('strong',g.name+' — '+g.action),el('small',g.meals.join(', ')+' | '+g.quantityStatus));
  if(g.classification==='covered'){const row=el('div',undefined,'shopping-item');row.append(body);containers.covered.append(row);continue}
  const label=el('label',undefined,'shopping-item'),c=el('input');c.type='checkbox';c.checked=!!shoppingChecked[listKey(g)];c.onchange=()=>{shoppingChecked[listKey(g)]=c.checked;store('snapdish-shopping-v6',shoppingChecked);status('shoppingStatus',shoppingStatus(groups))};
  label.append(c,body);containers[g.classification].append(label);
 }
 for(const [key,msg] of Object.entries({buy:'No measured purchases needed.',review:'No items requiring quantity review.',covered:'No fully covered items.'})){if(!containers[key].children.length)containers[key].append(el('p',msg,'muted'))}
 status('shoppingStatus',shoppingStatus(groups));$('exportShopping').disabled=!groups.length;$('uncheckShopping').disabled=!groups.some(g=>g.classification!=='covered');
}
function shoppingListText(groups,restock,start){
 const lines=['SnapDish shopping list — '+start+' to '+addDays(start,6),'Check actual stock, quantities, and food storage. Only uncooked planned meals in the selected week are included.'];
 for(const [key,title] of [['buy','BUY'],['review','REVIEW BEFORE BUYING'],['covered','COVERED BY RECORDED PANTRY']]){
  lines.push('',title);const items=groups.filter(g=>g.classification===key);
  for(const g of items)lines.push((key==='covered'?'':shoppingChecked[listKey(g)]?'[x] ':'[ ] ')+g.name+' — '+g.action+' | '+g.quantityStatus);
  if(!items.length)lines.push('None');
 }
 lines.push('','OPTIONAL RESTOCK',...restock.map(i=>'[ ] '+i.name+' (verify needed quantity)'));
 return lines.join('\n');
}
function drawPlanner(){
 const box=$('planDays');box.replaceChildren();
 $('planStart').value=planningWeek();
 const entries=visiblePlan(),start=$('planStart').value;
 $('weekRange').textContent=start+' to '+addDays(start,6)+' | '+new Set(entries.map(m=>m.date)).size+' of 7 days planned';weeklyPriorityNotice(start);
 for(let n=0;n<7;n++){const date=addDays($('planStart').value,n),col=el('article',undefined,'plan-day'),name=new Date(date+'T12:00:00').toLocaleDateString(undefined,{weekday:'long',month:'short',day:'numeric'});col.append(el('h3',name));
 const meals=entries.filter(m=>m.date===date);if(!meals.length)col.append(el('p','No meal planned','muted'));
 for(const m of meals){const entry=el('div',undefined,'plan-entry'),det=el('details'),remove=el('button','Remove meal','subtle'),list=el('ul');remove.type='button';remove.onclick=()=>{mealPlan=mealPlan.filter(x=>x.id!==m.id);persistPlan()};
 m.ingredients.forEach(i=>list.append(el('li',i.quantity+' - '+i.name)));det.append(el('summary','Recipe details'),list);
 if(m.steps?.length){const steps=el('ol');m.steps.forEach(s=>steps.append(el('li',s)));det.append(steps)}else if(m.instructions)det.append(el('p',m.instructions,'source-instructions'));
 if(m.source)det.append(onlineLink('Recipe source',m.source));det.append(el('p','Check original cooking measures, storage history and safe preparation.','muted'));
 if(m.id===latestPlannedId){entry.className='plan-entry newly-planned';entry.append(el('p','Just selected','priority-mark'));}entry.append(el('h4',m.title),el('p',m.portions?m.portions+' servings':'Original quantities (yield unknown)','recipe-meta'));const priority=m.cooked||m.date<day()?[]:dateMatches(m,weeklyUrgentStock(start,stockForDate(m.date)));if(priority.length)entry.append(el('p','Use soon: '+priority.map(i=>i.name+' (review by '+i.date+')').join(', ')+' — check actual stock and storage.','priority-mark'));entry.append(det,m.cooked?cookedSummary(m):cookControl(m),remove);col.append(entry)}
 box.append(col)}
 drawShopping();drawRestock()
}
let weeklyDraft=[],weeklyBase='',weeklyContext='',weeklyBusy=false;
function weeklyKey(){return JSON.stringify({taste:tasteKey(),today:day(),pantry,preferences:prefs(),restrictions:$('restrictions').value,plan:mealPlan,start:$('planStart').value,cuisine:$('cuisine').value})}
function weeklyUrgentStock(start,stock=eligiblePantry()){
 const end=addDays(start,7);return stock.filter(i=>validDay(i.date)&&i.date<=end).sort((a,b)=>a.date.localeCompare(b.date)||a.name.localeCompare(b.name));
}
function dateMatches(m,stock){return stock.filter(i=>m.ingredients.some(x=>matchIngredient(i.name,x.name)))}
function coveredByPlan(i,entries){return entries.some(m=>!m.cooked&&m.date>=day()&&m.date<i.date&&m.ingredients.some(x=>matchIngredient(i.name,x.name)))}
function buildWeeklyDraft(recipes,start){
 const available=eligiblePantry(),urgent=weeklyUrgentStock(start,available),deadlines=[...new Set(urgent.map(i=>i.date))],entries=mealPlan.filter(m=>m.date>=start&&m.date<=addDays(start,6)),used=new Set(entries.map(m=>nameKey(m.title))),covered=new Set(urgent.filter(i=>coveredByPlan(i,mealPlan))),rows=[],p=prefs();
 const excludes=$('restrictions').value.split(',').map(nameKey).filter(Boolean);
 const pool=recipes.filter(m=>m.ingredients.every(i=>!excludes.some(x=>nameKey(i.name).includes(x))));
 for(let n=0;n<7;n++){
  const date=addDays(start,n);if(date<day()||entries.some(m=>m.date===date))continue;
  const stock=stockForDate(date,available);
  const choices=pool.filter(m=>passesPreferences(m,stock)&&(!m.packageSpecific||dateMatches(m,stock).some(i=>m.ingredients[0]&&matchIngredient(i.name,m.ingredients[0].name)))).map(m=>{
   const matched=dateMatches(m,stock),priority=urgent.filter(i=>matched.includes(i)&&!covered.has(i));
   return {m,matched,priority};
  });
  choices.sort((a,b)=>{
   if(p.prioritizeSoon)for(const deadline of deadlines){const diff=b.priority.filter(i=>i.date===deadline).length-a.priority.filter(i=>i.date===deadline).length;if(diff)return diff;}
   return Number(b.matched.length>0)-Number(a.matched.length>0)||Number(used.has(nameKey(a.m.title)))-Number(used.has(nameKey(b.m.title)))||missingCount(a.m,stock)-missingCount(b.m,stock)||personalizationScore(b.m)-personalizationScore(a.m)||(recipeTime(a.m)??999)-(recipeTime(b.m)??999)||a.m.title.localeCompare(b.m.title);
  });
  const choice=choices[0];if(!choice)continue;const {m,matched,priority}=choice,repeated=used.has(nameKey(m.title));
  used.add(nameKey(m.title));for(const i of matched)covered.add(i);
  rows.push({date,meal:m,selected:true,repeated,matched:matched.map(i=>i.name),priority:p.prioritizeSoon?priority.map(i=>({name:i.name,date:i.date})):[]});
 }return rows;
}
function weeklyPriorityNotice(start){
 const first=nextOpenDay(start),urgent=weeklyUrgentStock(start).filter(i=>!coveredByPlan(i,mealPlan));
 const early=urgent.filter(i=>!first||i.date<=first);
 const box=$('weeklyPriorityNotice');
 box.hidden=!early.length;
 box.textContent=early.length?'Review before the next open meal day: '+early.map(i=>i.name+' (review by '+i.date+')').join(', ')+'. These items will not count as matches on or after their review date. Choose This week if an earlier day is available, or review storage and stock.':'';
}
function drawWeeklyDraft(){
 const box=$('weeklyDraft');box.replaceChildren();
 for(const row of weeklyDraft){const m=row.meal,c=el('input');c.type='checkbox';c.checked=row.selected;c.onchange=()=>{row.selected=c.checked;$('saveWeekly').disabled=!weeklyDraft.some(x=>x.selected)};
 const label=el('label',undefined,'check');label.append(c,el('strong',new Date(row.date+'T12:00:00').toLocaleDateString(undefined,{weekday:'long',month:'short',day:'numeric'})+' | '+m.title+(row.repeated?' (repeat recipe)':'')));const card=el('article',undefined,'meal'),stock=stockForDate(row.date),missing=m.ingredients.filter(i=>!stock.some(p=>matchIngredient(p.name,i.name)));
 card.append(label,el('p',(m.sourceProvider==='Forkue'?'Online recipe':'Offline recipe')+' | '+(m.ingredients.length-missing.length)+' of '+m.ingredients.length+' ingredients matched for this day','recipe-meta'),el('p',row.matched.length?'Use: '+row.matched.join(', '):'Shopping needed: no pantry ingredients confirmed for this day.','muted'));
 if(row.priority.length)card.append(el('p','Prioritized to use soon: '+row.priority.map(i=>i.name+' (review by '+i.date+')').join(', '),'priority-mark'));
 if(missing.length)card.append(el('p','Buy or review: '+missing.map(i=>i.name).join(', '),'muted'));
 card.append(onlineCard({...m,ingredients:m.ingredients.map(i=>({...i,inPantry:!missing.includes(i)})),cuisine:m.cuisine||'Local recipe',category:m.category||'Meal',matched:m.ingredients.length-missing.length,missing:missing.length},row.date));box.append(card)}

 $('saveWeekly').disabled=!weeklyDraft.some(x=>x.selected);
}
async function generateWeekly(){
 if(weeklyBusy)return;const start=planningWeek();$('planStart').value=start;
 if(!nextOpenDay(start))return status('weeklyStatus','No open future days in this week. Choose Next week.');
 if(!eligiblePantry().length&&Number(prefs().maxMissing)===0)return status('weeklyStatus','No eligible pantry ingredients for pantry-only planning. Review storage details or change Shopping preference in Recipes. Held items are not used.');
 weeklyBusy=true;$('generateWeekly').disabled=true;$('saveWeekly').disabled=true;weeklyDraft=[];drawWeeklyDraft();weeklyBase=start;weeklyContext=weeklyKey();
 const pool=[],seen=new Set(),selectedCuisine=$('cuisine').value||'Any',add=items=>{for(const m of items||[]){if(!m?.title||!Array.isArray(m.ingredients)||!m.ingredients.length||seen.has(nameKey(m.title))||(selectedCuisine!=='Any'&&nameKey(m.cuisine||'')!==nameKey(selectedCuisine)))continue;seen.add(nameKey(m.title));pool.push(m)}};add(favoriteRecipes);
 let source='',onlineOk=false,onlineIssue='';
 try{
  status('weeklyStatus','Preparing offline recipes and checking online discovery...');
  const body={inventory:pantry,restrictions:$('restrictions').value,cuisine:selectedCuisine};
  const post=(path,data)=>fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  // Always build a full local pool first, independently of online availability or inventory coverage.
  try{let r=await post('/api/weekly-local',body);if(!r.ok)r=await post('/api/weekly-local',{...body,inventory:[]});if(r.ok)add((await r.json()).recipes);}catch{}
  // Online search is optional: a network or provider failure never discards local choices.
  if(eligiblePantry().length){
   const searches=selectedCuisine==='Any'?preferredCuisines().map(cuisine=>({cuisine,page:1})):[];for(let page=1;searches.length<3;page++)searches.push({cuisine:selectedCuisine,page});
   const ended=new Set();for(const q of searches){if(ended.has(q.cuisine))continue;
    try{const r=await post('/api/online-recipes',{...body,recommend:true,cuisine:q.cuisine,page:q.page});const d=await r.json();
     if(!r.ok){onlineIssue=d.error||'Recipe request failed';break;}
     add(d.recipes);if(d.fallbackReason){onlineIssue=d.fallbackReason;break;}onlineOk=true;if(!d.hasMore)ended.add(q.cuisine);
    }catch(e){onlineIssue='Connection failed';break;}
   }
  }
  source=onlineOk?'Online discovery and offline recipes included. ':onlineIssue?'Online unavailable ('+onlineIssue+'); offline recipes included. ':'Offline recipes included. ';
 }finally{weeklyBusy=false;$('generateWeekly').disabled=false;}
 if(weeklyContext!==weeklyKey())return status('weeklyStatus','Pantry, filters or plan changed. Generate again.');
 weeklyDraft=buildWeeklyDraft(pool,start);drawWeeklyDraft();const uncovered=prefs().prioritizeSoon?weeklyUrgentStock(start).filter(i=>!coveredByPlan(i,mealPlan)&&!weeklyDraft.some(r=>r.date<i.date&&r.matched.some(n=>matchIngredient(n,i.name)))):[];const shoppingOnly=weeklyDraft.filter(r=>!r.matched.length).length;status('weeklyStatus',source+(weeklyDraft.length?weeklyDraft.length+' meal(s) ready to review and save. '+(shoppingOnly?shoppingOnly+' day(s) need shopping because no eligible pantry item matches. ':'')+'One per open future day, Monday-Sunday. Existing days remain unchanged. Check quantities and storage before cooking. ':'No meals fit your selected cuisine, time, or shopping limits. Try Any cuisine, a longer cooking time, or allow missing ingredients in Recipes. ')+(uncovered.length?' Not assigned before review: '+uncovered.map(i=>i.name+' ('+i.date+')').join(', ')+'. Check these items separately.':''));
}
function saveWeekly(){
 if(weeklyBusy||weeklyContext!==weeklyKey())return status('weeklyStatus','Pantry or plan changed. Generate again.');
 const chosen=weeklyDraft.filter(x=>x.selected);if(!chosen.length)return;
 if(chosen.some(x=>x.date<day()||mealPlan.some(m=>m.date===x.date)))return status('weeklyStatus','Dates or planned meals changed. Generate again.');
 if(mealPlan.length+chosen.length>100)return status('weeklyStatus','Meal plan limit reached.');
 const next=[...mealPlan];for(const row of chosen){const m=row.meal,b=Number(m.servings),t=Number(prefs().usualServings),valid=Number.isInteger(b)&&b>=1&&b<=24&&Number.isInteger(t)&&t>=1&&t<=24;next.push({id:Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,9),date:row.date,title:m.title,portions:valid?t:null,ingredients:m.ingredients.map(i=>({name:i.name,quantity:scaleQuantity(i.quantity,valid?t/b:1)})),instructions:m.instructions||'',steps:m.steps||[],source:m.source||'',cuisine:m.cuisine||'Local recipe'})}
 if(!persistKitchen(pantry,next,usageLog))return status('weeklyStatus','Could not save. Your existing plan is unchanged.');
 mealPlan=next;shoppingChecked={};store('snapdish-shopping-v6',shoppingChecked);weeklyDraft=[];drawWeeklyDraft();drawPlanner();status('weeklyStatus',chosen.length+' meals saved to your weekly plan. Shopping list updated.');status('plannerStatus',chosen.length+' meals added successfully.');
}
$('generateWeekly').onclick=generateWeekly;$('saveWeekly').onclick=saveWeekly;
function choosePlanWeek(date){
 $('planStart').value=mondayOf(date)||mondayOf(day());store('snapdish-plan-start-v12',$('planStart').value);latestPlannedId='';weeklyDraft=[];weeklyContext='';drawWeeklyDraft();status('weeklyStatus','Choose recipes for this Monday-Sunday week. Past days are not filled.');status('plannerStatus','');drawPlanner();
}
const savedPlanStart=read('snapdish-plan-start-v12','');$('planStart').value=preferredWeek(savedPlanStart,day(),mealPlan);$('planStart').onchange=()=>choosePlanWeek($('planStart').value);$('todayPlan').onclick=()=>choosePlanWeek(day());$('nextWeekPlan').onclick=()=>choosePlanWeek(addDays(planningWeek(),7));
$('showShopping').onclick=()=>{const panel=$('shoppingPanel');panel.open=true;panel.scrollIntoView({behavior:'smooth',block:'start'});};
$('uncheckShopping').onclick=()=>{shoppingChecked={};store('snapdish-shopping-v6',shoppingChecked);drawShopping()};
$('exportShopping').onclick=()=>{const groups=buildShopping(visiblePlan()),restock=restockItems().filter(i=>restockChecked.includes(nameKey(i.name)));const text=shoppingListText(groups,restock,planningWeek());const url=URL.createObjectURL(new Blob([text],{type:'text/plain'})),a=el('a');a.href=url;a.download='snapdish-shopping-list.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};

const unitOptions=[['','Unknown / choose unit'],['each','Each / count'],['g','Grams (g)'],['kg','Kilograms (kg)'],['oz','Ounces (oz)'],['lb','Pounds (lb)'],['ml','Milliliters (mL)'],['l','Liters (L)'],['cup','Cups'],['tbsp','Tablespoons'],['tsp','Teaspoons'],['clove','Cloves'],['can','Cans'],['bunch','Bunches'],['slice','Slices'],['package','Packages']];
function validQuantity(i){return i.quantity==null||i.quantity===''||(typeof i.quantity==='number'&&Number.isFinite(i.quantity)&&i.quantity>=0&&i.quantity<=100000&&unitOptions.some(([v])=>v&&v===i.unit))}
function roundAmount(n){return Math.round(n*1e6)/1e6}
function unitNorm(u){const k=String(u||'').trim().toLowerCase();return ({'':'each',count:'each',each:'each',piece:'each',pieces:'each',ea:'each',pc:'each',pcs:'each',gram:'g',grams:'g',kg:'kg',kilogram:'kg',kilograms:'kg',g:'g',ounce:'oz',ounces:'oz',oz:'oz',pound:'lb',pounds:'lb',lb:'lb',lbs:'lb',ml:'ml',milliliter:'ml',milliliters:'ml',liter:'l',liters:'l',l:'l',cup:'cup',cups:'cup',tbsp:'tbsp',tablespoon:'tbsp',tablespoons:'tbsp',tsp:'tsp',teaspoon:'tsp',teaspoons:'tsp',clove:'clove',cloves:'clove',can:'can',cans:'can',bunch:'bunch',bunches:'bunch',slice:'slice',slices:'slice',package:'package',packages:'package',pkg:'package',pkgs:'package',pack:'package',packs:'package'})[k]||null}
function normalizeInventoryUnit(raw){const k=String(raw??'').trim();if(!k)return '';const unit=unitNorm(k);return unitOptions.some(([v])=>v&&v===unit)?unit:''}
// Never infer a unit or treat an unverified amount as measured stock.
function normalizeDraftQuantity(item){const i={...item};if(i.quantity==null||String(i.quantity).trim()===''){i.quantity=null;i.unit='';return i}const q=typeof i.quantity==='string'&&/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(i.quantity.trim())?Number(i.quantity):i.quantity;if(typeof q!=='number'||!Number.isFinite(q)||q<0||q>100000)return i;const unit=normalizeInventoryUnit(i.unit);if(!unit){i.quantityHint={amount:q,unit:String(i.unit??'').slice(0,40)};i.quantity=null;i.unit='';return i}i.quantity=q;i.unit=unit;delete i.quantityHint;return i}
function inventoryQuantityText(i,unknown){if(i.quantityHint||!knownStock(i))return unknown+(i.quantityHint||i.quantity!=null&&i.quantity!==''?' - review amount':'');return i.quantity+' '+i.unit}
function quantityReviewNotice(){const count=pantry.filter(i=>i.quantityHint).length;return count?count+' ingredient(s) saved with unverified amounts. Confirm their units later for quantity tracking. ':''}
function convertAmount(value,from,to){const a=unitNorm(from),b=unitNorm(to);if(!a||!b)return null;if(a===b)return value;const scale={g:1,kg:1000,oz:28.349523125,lb:453.59237,ml:1,l:1000};const sameMass=['g','kg','oz','lb'].includes(a)&&['g','kg','oz','lb'].includes(b);const sameVolume=['ml','l'].includes(a)&&['ml','l'].includes(b);return sameMass||sameVolume?value*scale[a]/scale[b]:null}
function knownStock(i){return validQuantity(i)&&i.quantity!=null&&i.quantity!==''&&!!i.unit}
function needInUnit(quantity,unit){const part=amountParts(quantity);if(!part||!Number.isFinite(part.amount)||part.amount<0)return null;return convertAmount(part.amount,part.unit,unit)}
let usageLog=Array.isArray(kitchenSnapshot?.usageLog)?kitchenSnapshot.usageLog:[];
function persistKitchen(nextPantry,nextPlan,nextLog,nextArchive=inventoryArchive){
 if(!store('snapdish-kitchen-v7',{pantry:nextPantry,mealPlan:nextPlan,usageLog:nextLog,archive:nextArchive}))return false;
 store('snapdish-pantry-v3',nextPantry);store('snapdish-plan-v6',nextPlan);return true;
}
function synchronizeKitchen(){draft=pantry.map(i=>({...i}));drawDraft(false);editingPantry=false;store('snapdish-pending-draft-v8',null);shoppingChecked={};store('snapdish-shopping-v6',shoppingChecked);resetRecipes();resetOnline();drawPlanner();drawFavorites();historyStatus();stats();drawInsights()}
function deductionPreview(m){
 const available=eligiblePantry(),groups=new Map(),skipped=new Map();
 for(const i of m.ingredients){
  const key=canonicalIngredient(i.name),matches=available.filter(p=>matchIngredient(p.name,i.name));
  if(matches.length!==1){skipped.set(key,{name:i.name,reason:matches.length?'Multiple matching pantry entries; review manually':'No eligible saved stock'});continue}
  const p=matches[0];if(!knownStock(p)||!p.id){skipped.set(key,{name:i.name,reason:'Saved quantity or unit is unknown'});continue}
  const proposed=needInUnit(i.quantity,p.unit);let g=groups.get(p.id);
  if(!g){g={id:p.id,name:p.name,unit:p.unit,stock:p.quantity,amount:0,compatible:true,recipeAmounts:[]};groups.set(p.id,g)}
  g.recipeAmounts.push(i.quantity);if(proposed===null)g.compatible=false;else g.amount+=proposed;
 }
 const proposals=[...groups.values()].map(g=>{
  const amount=g.compatible?roundAmount(g.amount):null;
  const reason=amount===null?'Recipe quantity or unit needs review':amount>g.stock?'Recipe needs more than recorded stock':amount<=0?'No positive measured quantity':'';
  return {...g,amount:reason?null:amount,reason};
 });
 for(const g of proposals)if(g.reason)skipped.set(canonicalIngredient(g.name),{name:g.name,reason:g.reason});
 return {proposals,skipped:[...skipped.values()]};
}
function proposeDeductions(m){return deductionPreview(m).proposals}
function recordCooked(id,actual=null){
 if(busy||editingPantry||weeklyBusy||onlineBusy)return 'Save pantry changes and finish any active scan or recipe generation first.';
 const meal=mealPlan.find(m=>m.id===id);if(!meal||meal.cooked)return 'Meal is already cooked or no longer in the plan.';
 const preview=deductionPreview(meal),allowed=new Map(preview.proposals.map(g=>[g.id,g]));
 if(actual===null)actual=preview.proposals.filter(g=>g.amount!==null).map(g=>({id:g.id,name:g.name,unit:g.unit,amount:g.amount}));
 if(!Array.isArray(actual))return 'Invalid deductions.';
 const next=pantry.map(i=>({...i})),events=[],seen=new Set(),deductions=[];
 for(const a of actual){
  const g=allowed.get(a.id),p=next.find(i=>i.id===a.id);
  if(!g||!p||seen.has(a.id)||a.unit!==p.unit||!Number.isFinite(a.amount)||a.amount<0||a.amount>p.quantity)return 'Review amounts: each must be within confirmed stock in the recorded unit.';
  seen.add(a.id);
  const amount=roundAmount(a.amount);if(amount===0)continue;
  p.quantity=roundAmount(p.quantity-amount);
  const usedUp=p.quantity===0;deductions.push({name:p.name,amount,unit:p.unit,remaining:p.quantity,usedUp});
  events.push({type:'used',date:day(),name:p.name,amount,unit:p.unit,meal:meal.title,mealId:meal.id,soon:!!p.date&&p.date>day()&&p.date<=addDays(day(),3),sample:!!p.sample});
 }
 const deductedNames=new Set(deductions.map(d=>canonicalIngredient(d.name)));
 const skipped=[...new Map([...preview.skipped,...preview.proposals.filter(g=>!deductedNames.has(canonicalIngredient(g.name))).map(g=>({name:g.name,reason:g.reason||'No deduction confirmed'}))].filter(x=>!deductedNames.has(canonicalIngredient(x.name))).map(x=>[canonicalIngredient(x.name),x])).values()];
 const nextPlan=mealPlan.map(m=>m.id===id?{...m,cooked:day(),deductions,deductionSkipped:skipped}:m),nextLog=[{type:'cooked',date:day(),meal:meal.title,mealId:meal.id,cuisine:meal.cuisine||'',source:meal.source||''},...events,...usageLog];
 if(!commitInventory(next,nextPlan,nextLog))return 'Could not save. No deductions were applied.';
 mealPlan=nextPlan;usageLog=nextLog;synchronizeKitchen();return '';
}
function cookedSummary(m){
 const box=el('div',undefined,'cook-summary');box.append(el('p','Cooked on '+m.cooked,'priority-mark'));
 if(Array.isArray(m.deductions)){
  const list=el('ul');for(const d of m.deductions)list.append(el('li',d.name+': −'+d.amount+' '+d.unit+' | '+(d.usedUp?'Used up; moved to history':d.remaining+' '+d.unit+' remaining after this meal')));
  box.append(el('p',m.deductions.length? 'Pantry updated:':'No quantities deducted.','muted'));if(m.deductions.length)box.append(list);
 }
 if(m.deductionSkipped?.length)box.append(el('p','Not deducted: '+m.deductionSkipped.map(d=>d.name+' ('+d.reason+')').join('; '),'notice'));
 return box;
}
function cookControl(m){
 const wrap=el('div',undefined,'cook-actions'),preview=deductionPreview(m),automatic=preview.proposals.filter(g=>g.amount!==null),note=el('p','','status');
 const auto=el('button',automatic.length?'Mark cooked & deduct automatically':'Mark cooked (no automatic deductions)','primary');auto.type='button';note.setAttribute('role','status');
 wrap.append(el('p','When you cook the planned portions, SnapDish can use the recipe amounts to update your saved pantry. Check that the amounts below match what you actually used.','muted'));
 if(automatic.length){const list=el('ul',undefined,'cook-preview');for(const g of automatic)list.append(el('li',g.name+': −'+g.amount+' '+g.unit+' | '+roundAmount(g.stock-g.amount)+' '+g.unit+' left'));wrap.append(list)}
 if(preview.skipped.length)wrap.append(el('p','Will skip: '+preview.skipped.map(g=>g.name+' ('+g.reason+')').join('; ')+'. Adjust actual amounts or update pantry separately if needed.','notice'));
 auto.onclick=()=>{const current=mealPlan.find(x=>x.id===m.id);if(!current||current.cooked){note.textContent='Meal already marked cooked.';return}if(JSON.stringify(deductionPreview(current))!==JSON.stringify(preview)){note.textContent='Pantry changed. Reopen Plan to review updated amounts.';return}const result=recordCooked(m.id);if(result)note.textContent=result;else status('plannerStatus','Meal marked cooked. Pantry, ingredient history and shopping list updated.')};
 wrap.append(auto,note);
 if(preview.proposals.length){
  const det=el('details',undefined,'cook-review'),body=el('div'),btn=el('button','Confirm cooked with these amounts','secondary'),inputs=[];btn.type='button';
  det.append(el('summary','Adjust actual quantities'),body);
  body.append(el('p','Edit quantities in their saved units. Leave blank or enter 0 to skip.','muted'));
  for(const g of preview.proposals){const input=el('input');input.type='number';input.min='0';input.max=String(g.stock);input.step='any';input.value=g.amount==null?'':String(g.amount);input.placeholder='Actual amount used';inputs.push({g,input});body.append(field(g.name+' ('+g.unit+') | stock: '+g.stock+' | recipe: '+g.recipeAmounts.join(' + '),input))}
  btn.onclick=()=>{const current=mealPlan.find(x=>x.id===m.id);if(!current||JSON.stringify(deductionPreview(current))!==JSON.stringify(preview)){note.textContent='Meal or pantry changed. Reopen Plan to review updated amounts.';return}const result=recordCooked(m.id,inputs.filter(x=>x.input.value!=='').map(({g,input})=>({id:g.id,name:g.name,unit:g.unit,amount:Number(input.value)})));if(result)note.textContent=result;else status('plannerStatus','Meal marked cooked. Confirmed quantities deducted and shopping list updated.')};
  body.append(btn);wrap.append(det);
 }
 return wrap;
}
function recordDiscard(name,amount,unit){
 if(busy||editingPantry)return 'Save pantry edits and finish active requests first.';
 const p=pantry.find(i=>nameKey(i.name)===nameKey(name));if(!p||!knownStock(p)||p.unit!==unit||!Number.isFinite(amount)||amount<=0||amount>p.quantity)return 'Enter a positive discarded amount no greater than known stock.';
 const next=pantry.map(i=>nameKey(i.name)===nameKey(name)?{...i,quantity:roundAmount(i.quantity-amount)}:{...i});
 const events=[{type:'discarded',date:day(),name:p.name,amount,unit,sample:!!p.sample},...usageLog];
 if(!commitInventory(next,mealPlan,events))return 'Could not save. No deduction was applied.';
 usageLog=events;synchronizeKitchen();return '';
}
function discardControl(i){
 const det=el('details',undefined,'cook-review'),input=el('input'),btn=el('button','Confirm discard','secondary'),note=el('p','','status');
 input.type='number';input.min='0';input.step='any';input.max=String(i.quantity);input.placeholder='Actual discarded amount';btn.type='button';
 btn.onclick=()=>{const amount=Number(input.value);if(!input.value||!confirm('Log '+amount+' '+i.unit+' discarded from '+i.name+' and subtract it from saved stock?'))return;const r=recordDiscard(i.name,amount,i.unit);if(r)note.textContent=r;else status('pantryStatus','Discard logged; tracked quantity updated.')};
 det.append(el('summary','Log discarded quantity'),field('Actual amount discarded ('+i.unit+')',input),btn,note);return det;
}
function drawInsights(){
 const cooked=usageLog.filter(e=>e.type==='cooked'),used=usageLog.filter(e=>e.type==='used'),discarded=usageLog.filter(e=>e.type==='discarded');
 status('cookedCount',cooked.length);status('usedCount',used.length);status('savedSoonCount',used.filter(e=>e.soon&&!e.sample).length);status('discardCount',discarded.length);
 drawWaste();const groups=new Map();for(const e of [...used,...discarded].filter(e=>!e.sample&&Number.isFinite(e.amount)&&e.unit)){const k=e.unit;const g=groups.get(k)||{used:0,discarded:0};g[e.type]+=e.amount;groups.set(k,g)}
 const box=$('utilization');box.replaceChildren();
 if(!groups.size)box.append(el('p','No real measured quantity activity yet. Fictional sample data is excluded from quantity totals.','muted'));
 for(const [unit,g] of groups)box.append(el('p',roundAmount(g.used)+' '+unit+' used | '+roundAmount(g.discarded)+' '+unit+' discarded','eval-row'));
 const soon=eligiblePantry().filter(p=>p.date&&p.date<=addDays(day(),3));$('homeSoon').replaceChildren(...(soon.length?soon.map(p=>el('p',p.name+' - review by '+p.date,'priority-mark')):[el('p','No eligible ingredients with upcoming review dates.','muted')]));
}
function downloadCsv(name,rows){const quote=x=>'"'+String(x??'').replace(/"/g,'""')+'"';const blob=new Blob([rows.map(r=>r.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
$('exportUsage').onclick=()=>downloadCsv('snapdish-kitchen-activity.csv',[['type','date','ingredient','amount','unit','meal','use_soon','sample'],...usageLog.map(e=>[e.type,e.date,e.name,e.amount,e.unit,e.meal,e.soon,e.sample])]);
let lastPrediction=null,recognitionStudies=read('snapdish-recognition-v7',[]);
if(!Array.isArray(recognitionStudies))recognitionStudies=[];
function capturePrediction(items,failed){lastPrediction={names:items.map(i=>i.name),date:new Date().toISOString(),provider:$('provider').value,region:$('region').value,partial:failed>0};$('groundTruth').value='';$('groundConfirmed').checked=false;drawEvaluation()}
function compareRecognition(prediction,reference){
 const p=new Set(prediction.map(nameKey).filter(Boolean)),r=new Set(reference.map(nameKey).filter(Boolean)),tp=[...p].filter(x=>r.has(x)),fp=[...p].filter(x=>!r.has(x)),fn=[...r].filter(x=>!p.has(x));
 const precision=p.size?tp.length/p.size:null,recall=r.size?tp.length/r.size:null,f1=precision===null||recall===null?null:precision+recall===0?0:2*precision*recall/(precision+recall);
 return {tp,fp,fn,precision,recall,f1}
}
const percent=n=>n==null?'N/A':(n*100).toFixed(1)+'%';
function drawEvaluation(){
 status('evalPrediction',lastPrediction?'Latest '+lastPrediction.provider+' scan'+(lastPrediction.partial?' (partial)':'')+': '+(lastPrediction.names.join(', ')||'No candidates'):'No scan captured yet. Run a scan to get unedited predictions.');
 $('evaluateScan').disabled=!lastPrediction||!$('groundConfirmed').checked;
 const box=$('evalResults');box.replaceChildren();
 for(const e of recognitionStudies.slice(0,8)){box.append(el('div',undefined,'eval-row'));const row=box.children[box.children.length-1];row.append(el('strong','Precision '+percent(e.precision)+' | Recall '+percent(e.recall)+' | F1 '+percent(e.f1)),el('p','Matched: '+(e.tp.join(', ')||'none')+' | False positives: '+(e.fp.join(', ')||'none')+' | Missed: '+(e.fn.join(', ')||'none'),'muted'),el('p',e.date+' | '+e.provider+' | '+e.region+(e.partial?' | partial scan':''),'muted'))}
 $('exportEval').disabled=!recognitionStudies.length;
}
$('groundConfirmed').onchange=drawEvaluation;$('groundTruth').oninput=()=>{$('groundConfirmed').checked=false;drawEvaluation()};
$('evaluateScan').onclick=()=>{if(!lastPrediction||!$('groundConfirmed').checked)return;const reference=$('groundTruth').value.split(',').map(s=>s.trim()).filter(Boolean);if(!reference.length)return status('evalStatus','Enter at least one verified reference ingredient.');const result=compareRecognition(lastPrediction.names,reference);recognitionStudies.unshift({...lastPrediction,reference,...result});recognitionStudies=recognitionStudies.slice(0,100);store('snapdish-recognition-v7',recognitionStudies);status('evalStatus','Evaluation saved. Exact-name matching; synonyms may count as mismatches.');$('groundConfirmed').checked=false;drawEvaluation()};
$('exportEval').onclick=()=>downloadCsv('snapdish-recognition-evaluation.csv',[['date','provider','region','partial','predicted','reference','true_positives','false_positives','false_negatives','precision','recall','f1'],...recognitionStudies.map(e=>[e.date,e.provider,e.region,e.partial,e.names.join('; '),e.reference.join('; '),e.tp.join('; '),e.fp.join('; '),e.fn.join('; '),e.precision,e.recall,e.f1])]);
const screenIds=['home','scanner','pantry','recipes','planner','analytics'];
function showScreen(id){
 const isQueue=id==='review-queue';if(isQueue)id='pantry';
 if(!screenIds.includes(id))id='home';for(const key of screenIds)$(key).hidden=key!==id;
 if(typeof document.querySelectorAll==='function')for(const a of document.querySelectorAll('.app-nav a')){if(a.dataset.screen===id)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')}
 if(typeof window!=='undefined')window.scrollTo(0,0);
 if(id==='analytics'||id==='home')drawInsights();if(id==='pantry'||id==='home')drawLifecycle();if(id==='pantry')drawPantryOverview();if(id==='planner')drawPlanner();if(id==='recipes')drawFavorites();if(isQueue&&typeof window!=='undefined')$('dueInventory').scrollIntoView({behavior:'smooth',block:'start'});
}
function navigate(id){if(typeof window!=='undefined'){if(window.location.hash!=='#'+id)window.location.hash=id;showScreen(id)}else showScreen(id)}
function selectRecipeMode(mode){$('localMode').hidden=mode!=='local';$('onlineMode').hidden=mode!=='online';$('tabLocal').setAttribute('aria-pressed',String(mode==='local'));$('tabOnline').setAttribute('aria-pressed',String(mode==='online'))}
function setupNav(){ $('tabLocal').onclick=()=>selectRecipeMode('local');$('tabOnline').onclick=()=>selectRecipeMode('online');selectRecipeMode('online');if(typeof window!=='undefined'){window.addEventListener('hashchange',()=>showScreen(window.location.hash.slice(1)));showScreen(window.location.hash.slice(1)||'home')}else showScreen('home') }
function saveScanInbox(){
 const ok=store('snapdish-scan-inbox-v8',candidates.map(c=>({...c,selected:false})));
 status('scanMemoryStatus',candidates.length+' pending ingredient(s). '+(ok?'Kept on this device until approved or dismissed.':'Not persisted; browser storage unavailable.'));
 return ok
}
function mergeScanInbox(latest){
 let skipped=0;
 const seen=new Set(candidates.map(c=>nameKey(c.name)));
 for(const c of latest){const key=nameKey(c.name);if(seen.has(key)){skipped++;continue}if(candidates.length>=60){skipped++;continue}candidates.push({...c,selected:false});seen.add(key)}
 saveScanInbox();return skipped
}
function archiveRecord(item,reason){
 return {id:item.id||newInventoryId(),name:item.name,recorded:item.recorded||'',date:item.date||'',quantity:item.quantity??null,unit:item.unit||'',sample:!!item.sample,reason,archivedOn:day(),resolved:reason!=='review-due'}
}
function partitionInventory(items,previous,archiveRemoved=false){
 const archive=[...previous],active=[],archivedIds=new Set(archive.map(a=>a.id)),incoming=new Set(items.map(i=>i.id).filter(Boolean));
 function retire(i,reason){if(!archivedIds.has(i.id)){const a=archiveRecord(i,reason);archive.unshift(a);archivedIds.add(a.id)}}
 if(archiveRemoved)for(const p of pantry){if(!incoming.has(p.id))retire(p,'removed')}
 for(const raw of items){const i={...raw,id:raw.id||newInventoryId()};
  if(archivedIds.has(i.id))continue;
  if(i.quantity===0){retire(i,'depleted');continue}
  if(i.date&&i.date<=day()){retire(i,'review-due');continue}
  active.push(i)
 }
 return {active,archive}
}
function commitInventory(next,nextPlan,nextLog,options={}){
 const {active,archive}=partitionInventory(next,options.archive??inventoryArchive,!!options.archiveRemoved);
 if(!persistKitchen(active,nextPlan,nextLog,archive))return false;
 pantry=active;inventoryArchive=archive;queueReminderSync();return true
}
function sweepInventory(){
 if(!pantry.some(i=>i.quantity===0||(i.date&&i.date<=day())))return false;
 if(busy)return false;
 if(!commitInventory(pantry,mealPlan,usageLog)){status('pantryStatus','Could not save inventory lifecycle update. Review-due items remain excluded.');return false}
 if(editingPantry){const archived=new Set(inventoryArchive.map(a=>a.id));draft=draft.filter(i=>!archived.has(i.id));store('snapdish-pending-draft-v8',draft);drawDraft(false);resetRecipes();resetOnline();drawPlanner();stats();drawInsights();status('pantryStatus','Review-due or empty saved ingredients moved to the review queue. Other pending edits were kept.')}
 else synchronizeKitchen();
 return true
}
function recordEntireItem(id,reason){
 if(busy||editingPantry)return 'Save pending pantry edits and finish scanning or generating recipes first.';
 const i=pantry.find(p=>p.id===id);if(!i)return 'Ingredient is no longer in active inventory.';
 if(!['used','discarded','removed'].includes(reason))return 'Invalid action.';
 const history=archiveRecord(i,reason==='used'?'used-up':reason),events=reason==='removed'?usageLog:[{type:reason,date:day(),name:i.name,amount:knownStock(i)?i.quantity:null,unit:knownStock(i)?i.unit:'',sample:!!i.sample,soon:reason==='used'&&pantryState(i)==='ready'&&!!i.date&&i.date<=addDays(day(),3)},...usageLog];
 if(!commitInventory(pantry.filter(p=>p.id!==id),mealPlan,events,{archive:[history,...inventoryArchive]}))return 'Could not save. No removal applied.';
 usageLog=events;synchronizeKitchen();return ''
}
function resolveArchived(id,reason){
 if(busy||editingPantry)return 'Save pending pantry edits and finish active requests first.';
 const i=inventoryArchive.find(a=>a.id===id&&!a.resolved);if(!i)return 'Item already resolved.';
 if(!['discarded','already-used','removed'].includes(reason))return 'Invalid action.';
 const log=reason==='removed'?usageLog:[{type:reason==='discarded'?'discarded':'used',date:day(),name:i.name,amount:Number.isFinite(i.quantity)?i.quantity:null,unit:i.unit,sample:!!i.sample,soon:false},...usageLog];
 const updated=inventoryArchive.map(a=>a.id===id?{...a,resolved:true,reason,resolvedOn:day()}:a);
 if(!persistKitchen(pantry,mealPlan,log,updated))return 'Could not save. Try again.';
 inventoryArchive=updated;usageLog=log;queueReminderSync();drawLifecycle();drawInsights();stats();return ''
}
function lifecycleControls(i){
 const wrap=el('div',undefined,'lifecycle-actions'),used=el('button','Used up','secondary'),discard=el('button','Discard all','subtle'),note=el('p','','status');
 used.type=discard.type='button';used.onclick=()=>{if(!confirm('Confirm you already used up all of '+i.name+'? This removes it from active inventory.'))return;const r=recordEntireItem(i.id,'used');if(r)note.textContent=r;else status('pantryStatus','Used-up ingredient removed. You can scan a new purchase.');};
 discard.onclick=()=>{if(!confirm('Confirm you actually discarded all of '+i.name+'? This removes it from active inventory.'))return;const r=recordEntireItem(i.id,'discarded');if(r)note.textContent=r;else status('pantryStatus','Discarded ingredient removed from active inventory.');};
 wrap.append(used,discard,note);return wrap
}
function drawLifecycle(){
 const due=inventoryArchive.filter(a=>!a.resolved&&a.reason==='review-due'),soon=pantry.filter(i=>pantryState(i)==='ready'&&i.date&&i.date<=addDays(day(),3));
 const makeAlert=(message,label,link,cls)=>{const row=el('div',undefined,'life-alert '+(cls||'')),a=el('a',label);a.href=link;row.append(el('p',message),a);return row};
 const home=$('homeLifecycle'),pan=$('pantryLifecycle');home.replaceChildren();pan.replaceChildren();
 if(due.length){home.append(makeAlert(due.length+' ingredient(s) reached their review dates and left active inventory. Confirm their disposition.','Review queue','#review-queue'));pan.append(makeAlert(due.length+' ingredient(s) awaiting disposition below.','Review queue','#review-queue'))}
 if(soon.length){home.append(makeAlert(soon.length+' ingredient(s) due for review within 3 days. Plan to use only if still appropriate.','Plan meals','#recipes','soon'));pan.append(makeAlert(soon.length+' ingredient(s) approaching review date.','Find meals','#recipes','soon'))}
 if(candidates.length)home.append(makeAlert(candidates.length+' scanned ingredient(s) waiting in local memory.','Review scans','#scanner','soon'));
 const list=$('dueInventory');list.replaceChildren();
 if(!due.length)list.append(el('p','Your review-date queue is empty.','muted'));
 for(const i of due){const row=el('article',undefined,'archive-row'),actions=el('div',undefined,'actions'),note=el('p','','status');
  row.append(el('h4',i.name),el('p','Review date: '+i.date+' | Moved: '+i.archivedOn+' | '+(i.quantity==null?'Quantity unknown':i.quantity+' '+i.unit),'muted'));
  for(const [label,reason] of [['Discarded','discarded'],['Already used up','already-used'],['Removed / unsure','removed']]){
   const b=el('button',label,'secondary');b.type='button';b.onclick=()=>{if(!confirm('Confirm '+i.name+': '+label+'? This records a completed disposition; no physical action is taken.'))return;const r=resolveArchived(i.id,reason);if(r)note.textContent=r};actions.append(b)}
  row.append(actions,note);list.append(row)
 }
 const history=$('removedInventory');history.replaceChildren();
 const recent=inventoryArchive.filter(a=>a.resolved).slice(0,20);
 if(!recent.length)history.append(el('p','No removed ingredients yet.','muted'));
 for(const i of recent)history.append(el('p',i.name+' - '+i.reason.replaceAll('-',' ')+' | '+(i.resolvedOn||i.archivedOn),'recent-removed'));
 status('reminderStatus','In-app reminders work when you open SnapDish. Optional desktop notifications require browser permission and the app to remain open.');
}
function signalReminder(){
 if(typeof Notification==='undefined'||Notification.permission!=='granted'||!read('snapdish-reminders-v8',false))return;
 const due=inventoryArchive.filter(a=>!a.resolved&&a.reason==='review-due').length,soon=pantry.filter(i=>pantryState(i)==='ready'&&i.date&&i.date<=addDays(day(),3)).length;
 if(!due&&!soon)return;
 const key=day()+':'+due+':'+soon;if(read('snapdish-reminder-last-v8','')===key)return;
 try{new Notification('SnapDish ingredient reminder',{body:(due?due+' ingredient(s) need removal review. ':'')+(soon?soon+' ingredient(s) approach their review dates. Check storage before using.':'')});store('snapdish-reminder-last-v8',key)}catch{status('reminderStatus','Desktop notification not supported here; in-app reminders remain available.')}
}
$('enableReminders').onclick=async()=>{
 if(typeof Notification==='undefined'){status('reminderStatus','This browser does not support desktop notifications. In-app reminders remain available.');return}
 try{const result=await Notification.requestPermission();if(result==='granted'){store('snapdish-reminders-v8',true);status('reminderStatus','Desktop reminders enabled while SnapDish is open.');signalReminder()}else status('reminderStatus','Notification permission not granted. In-app alerts still work.')}catch{status('reminderStatus','Desktop notifications unavailable. In-app alerts still work.')}
};
function setupLifecycleTimer(){
 if(typeof window==='undefined')return;
 const refresh=()=>{sweepInventory();stats();drawInsights();signalReminder()};
 window.addEventListener('focus',refresh);window.setInterval(refresh,60000);signalReminder()
}
$('exportMemory').onclick=()=>{const data={exportedAt:new Date().toISOString(),active:pantry,pendingDraft:editingPantry?draft:[],pendingScans:candidates.map(c=>({...c,selected:false})),archive:inventoryArchive};const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='snapdish-inventory-memory.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};

/* v0.9 grocery intake, local reminder snapshots, history and restock. */
let restockChecked=read('snapdish-restock-v9',[]);
if(!Array.isArray(restockChecked))restockChecked=[];
let backgroundEnabled=false,reminderChain=Promise.resolve(),groceryBusy=false;
async function groceryCall(payload,path='grocery'){
 const r=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
 const d=await r.json();if(!r.ok)throw Error(d.error||'Request failed');return d
}

/* Barcode product details remain with the review candidate across refreshes. */
const productLookups=new Set();
function productSourceLink(label,url){const link=el('a',label);link.href=url;link.target='_blank';link.rel='noopener noreferrer';link.referrerPolicy='no-referrer';return link}
function duplicateDraft(c){return draft.find(i=>barcodeKey(c.barcode)&&barcodeKey(i.barcode)===barcodeKey(c.barcode))||draft.find(i=>nameKey(i.name)===nameKey(c.name))}
function barcodeQuantityControl(c){const qty=el('input');qty.type='number';qty.min='1';qty.max='99';qty.step='1';qty.value=c.unit==='package'&&Number.isInteger(c.quantity)?c.quantity:'';qty.placeholder='Unknown';qty.onchange=()=>{const value=Number(qty.value);if(qty.value&&(!Number.isInteger(value)||value<1||value>99)){qty.value=c.quantity??'';return}c.quantity=qty.value?value:null;c.unit=qty.value?'package':'';saveScanInbox();drawCandidates()};const wrap=el('div',undefined,'barcode-quantity');wrap.append(field('Packages scanned (confirm or leave blank)',qty),el('p','Package size from catalog is not the number you own.','muted'));return wrap}
function updateDuplicate(c,existing,total,unit){
 if(!candidates.includes(c)||!draft.includes(existing)||duplicateDraft(c)!==existing)return 'Item changed. Review again.';
 if(existing.barcode&&c.barcode&&barcodeKey(existing.barcode)!==barcodeKey(c.barcode))return 'Different barcodes. Rename the proposed item or review separately.';
 if(!Number.isFinite(total)||total<=0||!validQuantity({quantity:total,unit}))return 'Enter a positive total with a valid unit.';
 const next={...existing,quantity:total,unit,hold:true,verified:false};delete next.quantityHint;
 if(!next.basis){Object.assign(next,newItem(existing.name),{id:existing.id,quantity:total,unit,recorded:existing.recorded||day()});delete next.sample}
 // Keep an existing review deadline as a cap, never extend it through a restock.
 if(existing.date&&(!next.labelDate||existing.date<next.labelDate))next.labelDate=existing.date;
 next.date='';next.window='';if(c.barcode&&!next.barcode)next.barcode=c.barcode;
 if(matchingProduct(next.barcode,c.product)){next.product=c.product;next.productConfirmed=nameKey(next.name)===nameKey(c.product.name);next.productVerifiedAt=c.productCachedAt||Date.now()}
 const updated=draft.map(i=>i===existing?next:i);if(!store('snapdish-pending-draft-v8',updated))return 'Could not save draft; nothing changed.';
 draft=updated;candidates=candidates.filter(x=>x!==c);saveScanInbox();drawDraft();drawCandidates();status('scanStatus','Stock updated in pantry draft. Review storage for all packages, then save.');navigate('pantry');return '';
}
function duplicateControl(c,existing){const box=el('div',undefined,'duplicate-card');box.append(el('strong','Already in pantry review: '+existing.name),el('p','Current total: '+(knownStock(existing)?existing.quantity+' '+existing.unit:'unknown')+'. Enter the new total, not just the new purchase. Only combine stock if it is the same product. Storage confirmation resets; use the oldest applicable date.','muted'));
 if(existing.barcode&&c.barcode&&barcodeKey(existing.barcode)!==barcodeKey(c.barcode)){box.append(el('p','Different barcode with the same name. Rename this candidate to keep the products separate.','notice'));return box}
 const qty=el('input'),unit=selectOptions(unitOptions,existing.unit||'package');qty.type='number';qty.min='0.000001';qty.step='any';qty.max='100000';qty.value=knownStock(existing)&&existing.unit==='package'&&c.unit==='package'&&Number.isFinite(c.quantity)?existing.quantity+c.quantity:'';qty.placeholder='Total after adding stock';const message=el('p',undefined,'status'),button=el('button','Update existing stock in review','secondary');button.type='button';button.onclick=()=>{message.textContent=updateDuplicate(c,existing,Number(qty.value),unit.value)};
 box.append(field('New total quantity',qty),field('Unit',unit),button,message);return box}
function productCard(c){
 const card=el('section',undefined,'barcode-product'),heading=el('div',undefined,'product-heading');
 heading.append(el('strong','Product identification'),el('span',c.barcode,'product-code'));card.append(heading);
 const data=c.product;
 if(data?.found){
  const info=el('div',undefined,'product-info');const image=productImage(data);if(image)info.append(image);
  if(c.productCachedAt)card.append(el('p','Previously confirmed catalog details (local cache). Verify the package; refresh online if changed.','muted'));
  const details=el('div',undefined,'product-details');
  details.append(el('h4',data.name),el('p',data.description||'No catalog description supplied.','product-description'));
  const facts=el('dl',undefined,'product-facts');
  for(const [label,value] of [['Brand',data.brand],['Package size',data.packageSize],['Serving size (label)',data.servingSize],['Category',data.category],['Catalog barcode',data.barcode]]){facts.append(el('dt',label),el('dd',value||'Not listed'))}
  details.append(facts);
  if(data.ingredients||data.allergens){const label=el('details',undefined,'product-label');label.append(el('summary','Catalog ingredient & allergen information'),el('p',data.ingredients||'Ingredients not listed.'));label.append(el('p','Listed allergens: '+(data.allergens||'Not listed')+' — always check the physical package.','muted'));details.append(label)}
  info.append(details);card.append(info);
  if(nameKey(c.name)!==nameKey(data.name)){const use=el('button','Use catalog product name','secondary');use.type='button';use.onclick=()=>{c.name=data.name;saveScanInbox();drawCandidates()};card.append(el('p','Proposed ingredient name differs from the catalog. Check the package before choosing.','notice'),use)}
  if(c.productError)card.append(el('p',c.productError,'notice'));
  if(typeof data.barcode==='string'&&SnapValid(data.barcode))card.append(productSourceLink('View catalog record (Open Food Facts)','https://world.openfoodfacts.org/product/'+data.barcode));
  card.append(el('p','Catalog match is not confirmation of the item, quantity, storage condition, or expiration date. Verify the printed label.','muted'));
 }else{
  card.append(el('p',c.productError|| (data?.mismatch?'Catalog returned a different barcode. Verify manually.':data?'No exact catalog record found. Search the web or enter the product name.':'Search this barcode to compare the product name, packaging and label.'),'muted'));
 }
 const actions=el('div',undefined,'actions product-actions'),lookup=el('button',productLookups.has(c.barcode)?'Looking up...':data?.found?'Refresh product details':'Lookup product details','secondary');
 lookup.type='button';lookup.disabled=productLookups.has(c.barcode);lookup.onclick=()=>lookupCandidate(c);
 actions.append(lookup,productSourceLink('Search barcode on the web','https://www.google.com/search?q='+encodeURIComponent('"'+c.barcode+'"')));
 card.append(actions,el('p','Only barcode digits are sent to the online catalog. Product photos, when available, are loaded from the catalog.','muted'));return card
}
async function lookupCandidate(c){
 if(!c.barcode||productLookups.has(c.barcode))return;
 productLookups.add(c.barcode);c.productError='';drawCandidates();
 try{const data=await groceryCall({action:'lookup',code:c.barcode});
 if(!candidates.includes(c))return;
 if(data.found||!c.product?.found){c.product=data;c.productCachedAt=null;}else c.productError='Catalog no longer returned this record; showing previously saved details.';
 if(data.found&&/^Barcode \d+$/.test(c.name))c.name=data.name;
 if(!saveScanInbox())c.productError='Details found but browser storage is unavailable. Keep this tab open.';
 }catch(e){if(candidates.includes(c))c.productError=e.message}
 finally{productLookups.delete(c.barcode);drawCandidates();stats()}
}

function addGroceryCandidate(code,name,recorded=day(),options={}){
 const clean=String(name||'').trim();if(!SnapValid(code))return 'Invalid barcode checksum.';
 const candidate={name:clean||'Barcode '+code,barcode:code,recorded,location:'Grocery barcode',confidence:'high',visual_evidence:'Checksum-valid UPC/EAN digits; product identity requires label verification.',selected:false};
 if(candidates.some(c=>barcodeKey(c.barcode)===barcodeKey(code)))return 'Already pending.';
 const cached=cachedProduct(code);if(cached){candidate.product=cached.product;candidate.productCachedAt=cached.verifiedAt;if(!clean)candidate.name=cached.product.name}
 if(Number.isInteger(options.packages)&&options.packages>=1&&options.packages<=99){candidate.quantity=options.packages;candidate.unit='package'}if(options.phoneId)candidate.phoneId=options.phoneId;
 if(candidates.length>=60)return 'Scan inbox full.';
 candidates.push(candidate);
 if(!saveScanInbox()){candidates.pop();return 'Browser storage unavailable.'}
 drawCandidates();stats();return '';
}
function SnapValid(c){return typeof c==='string'&&/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(c)&&[...c].reverse().reduce((s,v,i)=>s+Number(v)*(i%2?3:1),0)%10===0}
let phoneExpiryTimer, lastBarcodeProduct;
function drawPhoneState(d){if(phoneExpiryTimer)clearTimeout(phoneExpiryTimer);$('phoneQRPanel').hidden=!d.qr;$('phoneQR').src=d.qr||'';if(d.active&&typeof window!=='undefined')phoneExpiryTimer=setTimeout(()=>groceryCall({action:'state'}).then(drawPhoneState).catch(()=>drawPhoneState({active:false,pending:0})),Math.max(1000,d.expires-Date.now()+100));$('phoneLink').hidden=!d.url;$('copyPhoneLink').hidden=!d.url;$('phoneLink').value=d.url||'';status('phoneStatus',d.active?'Scan the QR code using your phone camera (same Wi-Fi). '+d.pending+' scan(s) waiting.':'Pairing inactive. '+d.pending+' scan(s) waiting.');}
async function importPhoneScans(){
 const d=await groceryCall({action:'inbox'}),ids=[],newCandidates=[];let added=0;
 for(const item of d.items){const date=new Date(item.recorded);const recorded=Number.isFinite(+date)?[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-'):day();
  const error=addGroceryCandidate(item.code,item.name,recorded,{packages:item.packages,phoneId:item.id});if(!error){added++;ids.push(item.id);newCandidates.push(candidates[candidates.length-1])}else if(error==='Already pending.'&&candidates.some(c=>c.phoneId===item.id&&barcodeKey(c.barcode)===barcodeKey(item.code)))ids.push(item.id)}
 if(ids.length)await groceryCall({action:'ack',ids});
 status('phoneStatus',added+' scan(s) imported into local review memory. '+(d.items.length-ids.length)+' remain on server; review duplicates or free inbox space.');
 if(typeof window!=='undefined'&&newCandidates.length){(async()=>{for(const c of newCandidates.filter(c=>!c.product?.found).slice(0,5))if(candidates.includes(c))await lookupCandidate(c)})();}return added
}
function queueReminderSync(){
 if(!backgroundEnabled||typeof window==='undefined')return;
 const items=[...pantry.filter(p=>!p.sample&&!p.hold&&p.date&&p.quantity!==0),...inventoryArchive.filter(a=>!a.sample&&!a.resolved&&a.reason==='review-due')].map(i=>({name:i.name,date:i.date})).slice(0,90);
 reminderChain=reminderChain.catch(()=>{}).then(()=>groceryCall({enabled:true,items},'reminders')).then(d=>status('backgroundStatus','Local reminder file synced: '+d.count+' items. Install the Windows task to receive alerts with the app closed.')).catch(e=>status('backgroundStatus','Reminder file not synced: '+e.message));
}
const favoriteStorage='snapdish-favorite-recipes-v19';
function safeRecipeUrl(value){try{const u=new URL(value);return u.protocol==='https:'?u.href:''}catch{return ''}}
function favoriteKey(m){return nameKey(m.title||'')+'|'+safeRecipeUrl(m.source)}
function favoriteSnapshot(m){
 if(!m||typeof m.title!=='string'||!m.title.trim()||!Array.isArray(m.ingredients)||!m.ingredients.length)return null;
 const out={title:m.title.slice(0,160),cuisine:String(m.cuisine||'Other').slice(0,80),category:String(m.category||'Meal').slice(0,80),source:safeRecipeUrl(m.source),sourceProvider:m.sourceProvider==='Forkue'?'Forkue':'Local recipe',image:safeRecipeUrl(m.image),imageCredit:String(m.imageCredit||'').slice(0,200),description:String(m.description||'').slice(0,500),embed:safeRecipeUrl(m.embed),servings:Number.isInteger(m.servings)?m.servings:null,ingredients:m.ingredients.slice(0,60).filter(i=>i&&typeof i.name==='string').map(i=>({name:i.name.slice(0,160),quantity:String(i.quantity||'Not specified').slice(0,120),original:typeof i.original==='string'?i.original.slice(0,300):''})),steps:Array.isArray(m.steps)?m.steps.filter(x=>typeof x==='string').slice(0,50).map(x=>x.slice(0,1000)):[],instructions:String(m.instructions||'').slice(0,6000)};
 for(const key of ['preparation_minutes','cooking_minutes','total_minutes'])out[key]=Number.isFinite(m[key])?m[key]:null;
 if(out.sourceProvider==='Forkue'&&(!out.source.startsWith('https://forkue.com/')||!out.embed.startsWith('https://forkue.com/')))return null;
 return out.ingredients.length?out:null;
}
const storedFavorites=read(favoriteStorage,[]);
let favoriteRecipes=Array.isArray(storedFavorites)?storedFavorites.map(favoriteSnapshot).filter(Boolean).slice(0,50):[];
function isFavorite(m){return favoriteRecipes.some(f=>favoriteKey(f)===favoriteKey(m))}
function recipeExcluded(m){const exclusions=$('restrictions').value.split(',').map(nameKey).filter(Boolean);return m.ingredients.some(i=>exclusions.some(x=>nameKey(i.name).includes(x)))}
function preferredCuisines(){const p=prefs();return [...new Set([p.preferredCuisine,p.secondCuisine].filter(c=>c&&c!=='Any'))]}
function historyScore(m){
 if(!$('learnHistory').checked)return 0;
 const cooked=usageLog.filter(e=>e.type==='cooked'&&e.meal).slice(0,30),title=nameKey(m.title||''),cuisine=nameKey(m.cuisine||'');
 const words=new Set(title.split(/\W+/).filter(w=>w.length>3&&!['with','recipe','easy','simple'].includes(w)));
 return Math.min(10,cooked.reduce((score,e)=>{
  if(nameKey(e.meal)===title)return score+4;
  if(cuisine&&cuisine!=='other'&&cuisine!=='local recipe'&&nameKey(e.cuisine||'')===cuisine)return score+2;
  return score+([...words].some(w=>nameKey(e.meal).split(/\W+/).includes(w))?1:0);
 },0));
}
function personalizationScore(m){return (isFavorite(m)?12:0)+(preferredCuisines().some(c=>nameKey(c)===nameKey(m.cuisine||''))?8:0)+historyScore(m)}
function tasteKey(){return JSON.stringify({favorites:favoriteRecipes.map(favoriteKey),learn:$('learnHistory').checked,history:$('learnHistory').checked?usageLog.filter(e=>e.type==='cooked').slice(0,30).map(e=>[e.meal,e.cuisine,e.date]):[]})}
function recommendationReason(m){
 const reasons=[];if(isFavorite(m))reasons.push('Saved favorite');if(preferredCuisines().some(c=>nameKey(c)===nameKey(m.cuisine||'')))reasons.push('Preferred '+m.cuisine+' cuisine');if(historyScore(m)>0)reasons.push('Matches cooking history');
 const note=el('p',reasons.join(' | '),'priority-mark');note.hidden=!reasons.length;return note;
}
function favoriteControl(m){
 const btn=el('button',isFavorite(m)?'♥ Saved favorite':'♡ Save favorite','secondary favorite-toggle');btn.type='button';btn.setAttribute('aria-pressed',String(isFavorite(m)));btn.setAttribute('data-favorite-key',favoriteKey(m));
 btn.onclick=()=>{
  const current=isFavorite(m);const saved=current?null:favoriteSnapshot(m);
  if(!current&&(!saved||favoriteRecipes.length>=50)){status('personalStatus',saved?'Favorite limit reached. Remove one first.':'This recipe could not be saved.');return}
  const draftWasCurrent=!weeklyBusy&&weeklyDraft.length>0&&weeklyContext===weeklyKey();const next=current?favoriteRecipes.filter(f=>favoriteKey(f)!==favoriteKey(m)):[...favoriteRecipes,saved];
  if(!store(favoriteStorage,next)){status('personalStatus','Could not save favorites on this device.');return}
  favoriteRecipes=next;if(draftWasCurrent)weeklyContext=weeklyKey();btn.textContent=isFavorite(m)?'♥ Saved favorite':'♡ Save favorite';btn.setAttribute('aria-pressed',String(isFavorite(m)));
  if(typeof document.querySelectorAll==='function')for(const other of document.querySelectorAll('[data-favorite-key]'))if(other.getAttribute('data-favorite-key')===favoriteKey(m)){other.textContent=isFavorite(m)?'♥ Saved favorite':'♡ Save favorite';other.setAttribute('aria-pressed',String(isFavorite(m)))}
  drawFavorites();historyStatus();
 };return btn;
}
function drawFavorites(){
 const box=$('favoritesList');box.replaceChildren();$('favoriteCount').textContent=favoriteRecipes.length+' saved';
 if(!favoriteRecipes.length){box.append(el('p','Save a favorite from Recipe Discovery or a weekly suggestion to find it here again.','muted'));return}
 for(const recipe of favoriteRecipes){
  if(!passesPreferences(recipe)){const row=el('article',undefined,'meal');row.append(el('h4',recipe.title),el('p','Not included under current filters or pantry availability.','muted'),favoriteControl(recipe));box.append(row);continue}
  const stock=eligiblePantry(),missing=missingCount(recipe,stock),m={...recipe,ingredients:recipe.ingredients.map(i=>({...i,inPantry:stock.some(p=>matchIngredient(p.name,i.name))})),matched:recipe.ingredients.length-missing,missing};box.append(onlineCard(m));
 }
}
function historyStatus(){const cuisines=preferredCuisines();status('personalStatus',(cuisines.length?'Preferred cuisines: '+cuisines.join(', ')+'. ':'No preferred cuisines selected. ')+favoriteRecipes.length+' favorite(s) saved. '+($('learnHistory').checked?'History ranking on.':'History ranking off.')+' Taste ranking runs on this device after pantry and review-date priorities.')}
function drawWaste(){
 const entries=usageLog.filter(e=>!e.sample&&e.date>=addDays(day(),-29)&&['used','discarded'].includes(e.type));
 const used=entries.filter(e=>e.type==='used'),discarded=entries.filter(e=>e.type==='discarded'),unknown=discarded.filter(e=>!Number.isFinite(e.amount));
 const box=$('wasteDashboard');box.replaceChildren(el('p',used.length+' confirmed use event(s) · '+discarded.length+' confirmed discard event(s) · '+unknown.length+' discard(s) with unknown quantity','priority-mark'));
 const groups=new Map();for(const e of entries){if(!Number.isFinite(e.amount)||!e.unit)continue;const g=groups.get(e.unit)||{used:0,discarded:0};g[e.type]+=e.amount;groups.set(e.unit,g)}
 for(const [u,g] of groups){const row=el('div',undefined,'waste-row'),bar=el('progress');bar.max=g.used+g.discarded||1;bar.value=g.discarded;bar.setAttribute('aria-label','Recorded discarded '+u);row.append(el('strong',u+': '+roundAmount(g.used)+' used / '+roundAmount(g.discarded)+' discarded'),bar);box.append(row)}
 if(!groups.size)box.append(el('p','No measured real-food activity in the last 30 days.','muted'));
}
function restockItems(){
 const result=[],seen=new Set(),planned=new Set(buildShopping(visiblePlan()).map(g=>g.key));for(const i of inventoryArchive){const key=nameKey(i.name);if(planned.has(canonicalIngredient(i.name))||i.sample||!i.resolved||!['used-up','depleted','already-used','discarded'].includes(i.reason)||i.archivedOn<addDays(day(),-14)||seen.has(key)||pantry.some(p=>nameKey(p.name)===key))continue;seen.add(key);result.push(i)}return result.slice(0,20)
}
function drawRestock(){
 const box=$('restockList'),items=restockItems();box.replaceChildren();for(const i of items){const label=el('label',undefined,'check'),c=el('input');c.type='checkbox';c.checked=restockChecked.includes(nameKey(i.name));c.onchange=()=>{const k=nameKey(i.name);restockChecked=c.checked?[...new Set([...restockChecked,k])]:restockChecked.filter(x=>x!==k);store('snapdish-restock-v9',restockChecked);$('exportShopping').disabled=!buildShopping(visiblePlan()).length&&!restockItems().some(x=>restockChecked.includes(nameKey(x.name)))};label.append(c,el('span',i.name+' ('+i.reason.replaceAll('-',' ')+')'));box.append(label)}
 if(!items.length)box.append(el('p','No optional recent restocks.','muted'));if(items.some(i=>restockChecked.includes(nameKey(i.name))))$('exportShopping').disabled=false;
}
// Receipt OCR: pixels are processed locally in a browser worker. No receipt upload.
function parseReceiptText(text){
 const lines=String(text||'').slice(0,30000).split(/\r?\n/).map(s=>s.trim().replace(/\s+/g,' ')).filter(Boolean);
 const dates=new Set();for(const l of lines){
  if(/\b(expir|exp|best.by|use.by|sell.by|valid.thru)\b/i.test(l))continue;
  for(const m of l.matchAll(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b|\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2}|\d{2})\b/g)){
   const y=m[1]||((m[6]||'').length===2?'20'+m[6]:m[6]),mo=m[2]||m[4],d=m[3]||m[5],date=y+'-'+mo.padStart(2,'0')+'-'+d.padStart(2,'0');
   if(validDay(date)&&date<=day())dates.add(date);
  }
 }
 const purchaseDate=dates.size===1?[...dates][0]:'';
 const items=[],seen=new Set();const exclude=/\b(?:subtotal|sub total|total|tax|sales tax|change|cash|credit|debit|balance|tender|payment|visa|mastercard|amex|discover|card|account|authorization|auth|approval|transaction|receipt|register|cashier|terminal|member(?:ship)?|loyalty|reward|points|savings|discount|coupon|refund|return|void|deposit|bag fee|bottle fee|rounding|tip|thank you|phone|address|www|http|email|date|time|order|items sold)\b/i;
 for(const original of lines){
  if(exclude.test(original))continue;const l=original.replace(/^\d{3,14}\s+(?=[a-z])/i,'');
  if(exclude.test(l)||/(?:\*{2,}|x{4,}|\d{7,}|@\w+\.)/i.test(l))continue;
  const price=l.match(/^(.+?)\s+\$?\d{1,5}\.\d{2}\s*[A-Z]?$/i);
  if(!price)continue;let name=price[1].trim(),quantity=null,unit='';
  const count=name.match(/^(\d{1,2})\s*(?:[x×]|ea\b)\s+(.+)$/i);
  const weight=name.match(/^(.+?)\s+(\d+(?:\.\d+)?)\s*(lb|kg|g|oz)\b(?:\s+@\s*\$?\d+(?:\.\d+)?(?:\s*\/?\s*(?:lb|kg|g|oz))?)?$/i);
  if(count){quantity=Number(count[1]);unit='package';name=count[2]}else if(weight){quantity=Number(weight[2]);unit=weight[3].toLowerCase();name=weight[1]}
  name=name.replace(/^\d{3,6}\s+/,'').trim();if(!/[a-z]{2}/i.test(name)||name.length<3||name.length>80||/\d{4,}|\b\d{1,2}[:/]\d{2}\b|\b(?:street|avenue|road|blvd)\b/i.test(name)||name.includes('@'))continue;
  if(quantity!==null&&(!Number.isFinite(quantity)||quantity<=0||quantity>100000)){quantity=null;unit=''}
  const k=nameKey(name);if(seen.has(k))continue;seen.add(k);items.push({name,quantity,unit});if(items.length>=30)break;
 }
 return {purchaseDate,items};
}
let receiptEnginePromise=null;
function loadReceiptEngine(){
 if(window.Tesseract?.createWorker)return Promise.resolve(window.Tesseract);
 if(receiptEnginePromise)return receiptEnginePromise;
 receiptEnginePromise=new Promise((resolve,reject)=>{
  const script=el('script');script.src='https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js';script.crossOrigin='anonymous';script.referrerPolicy='no-referrer';
  const timer=setTimeout(()=>{script.remove();reject(Error('OCR engine download timed out. Paste receipt text instead.'))},30000);
  script.onload=()=>{clearTimeout(timer);window.Tesseract?.createWorker?resolve(window.Tesseract):reject(Error('OCR engine did not initialize.'))};
  script.onerror=()=>{clearTimeout(timer);script.remove();reject(Error('OCR engine unavailable. Check your connection or paste receipt text.'))};document.head.append(script);
 }).catch(e=>{receiptEnginePromise=null;throw e});
 return receiptEnginePromise;
}
async function prepareReceiptImage(file){
 if(typeof createImageBitmap!=='function'||typeof document==='undefined'||!file||typeof file!=='object')return file;
 let bitmap;
 try{
  bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});
  const scale=Math.min(2,2600/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)return file;
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
  const data=ctx.getImageData(0,0,canvas.width,canvas.height),hist=new Uint32Array(256);
  for(let i=0;i<data.data.length;i+=4){const gray=Math.round(.299*data.data[i]+.587*data.data[i+1]+.114*data.data[i+2]);hist[gray]++;data.data[i]=data.data[i+1]=data.data[i+2]=gray;}
  const n=canvas.width*canvas.height;let lo=0,hi=255,sum=0;
  while(lo<255&&(sum+=hist[lo])<n*.02)lo++;sum=0;while(hi>0&&(sum+=hist[hi])<n*.02)hi--;
  if(hi-lo>30){for(let i=0;i<data.data.length;i+=4){const v=Math.max(0,Math.min(255,Math.round((data.data[i]-lo)*255/(hi-lo))));data.data[i]=data.data[i+1]=data.data[i+2]=v;}}
  ctx.putImageData(data,0,0);return await new Promise(resolve=>canvas.toBlob(b=>resolve(b||file),'image/png'));
 }catch{return file}finally{bitmap?.close()}
}
function receiptQuality(text,confidence){
 const result=parseReceiptText(text);
 const readable=result.items.filter(i=>! /[^a-z0-9\s&'’.,()\/+%-]/i.test(i.name)&&/[a-z]{2}/i.test(i.name));
 return {ok:readable.length>0&&readable.length===result.items.length&&!(Number.isFinite(confidence)&&confidence<55),count:readable.length};
}
async function receiptOCR(file,progress,engineLoader=loadReceiptEngine,qualityReport=()=>{}){
 const engine=await engineLoader();let worker,expired=false,timer;
 const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{expired=true;reject(Error('Recognition timed out. Retake a smaller photo or paste receipt text.'))},120000)});
 try{const initializing=engine.createWorker('eng',1,{workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js',logger:m=>{if(m.status==='recognizing text')progress('Reading receipt: '+Math.round((m.progress||0)*100)+'%');else progress('Preparing on-device recognition...')}}).then(async w=>{if(expired){await w.terminate();throw Error('Recognition timed out.')}return w});worker=await Promise.race([initializing,timeout]);
  const prepared=await prepareReceiptImage(file);
  if(worker.setParameters)await worker.setParameters({tessedit_pageseg_mode:'6',preserve_interword_spaces:'1'});
  let result=await Promise.race([worker.recognize(prepared),timeout]);
  const read=r=>String(r?.data?.text||'').slice(0,30000);
  if(!receiptQuality(read(result),result?.data?.confidence).ok&&worker.setParameters){
   progress('Trying a second reading method...');
   await worker.setParameters({tessedit_pageseg_mode:'11'});
   const retry=await Promise.race([worker.recognize(file),timeout]);
   const a=receiptQuality(read(result),result?.data?.confidence),b=receiptQuality(read(retry),retry?.data?.confidence);
   if((b.ok&&!a.ok)||(b.ok===a.ok&&b.count>a.count))result=retry;
  }
  qualityReport(result?.data?.confidence);return read(result);
 }finally{clearTimeout(timer);if(worker)await worker.terminate()}
}
function receiptReviewFields(c){
 const wrap=el('div',undefined,'receipt-review-fields'),date=el('input'),qty=el('input'),unit=selectOptions(unitOptions,normalizeInventoryUnit(c.unit)||'');
 date.type='date';date.max=day();date.value=c.purchase_date||'';qty.type='number';qty.min='0.000001';qty.max='100000';qty.step='any';qty.value=c.quantity??'';qty.placeholder='Unknown';
 function update(){const value=Number(qty.value);c.quantity=qty.value!==''&&Number.isFinite(value)&&value>0&&value<=100000?value:null;c.unit=c.quantity===null?'':unit.value;saveScanInbox()}
 date.onchange=()=>{c.purchase_date=validDay(date.value)&&date.value<=day()?date.value:'';saveScanInbox()};qty.oninput=unit.onchange=update;if(c.receiptAI){wrap.append(el('p','Printed receipt: '+c.receiptOriginal,'muted'),el('p','AI suggestion: '+c.receiptAI.name+' ('+c.receiptAI.confidence+' confidence; not a verified product)','notice'),el('p',c.receiptAI.reason,'muted'));}wrap.append(field('Purchase date (verify or leave blank)',date),field('Quantity (verify or leave blank)',qty),field('Unit',unit),el('p','Receipt abbreviations and quantities may be wrong. Compare with the actual products. If the unit is unknown, you can still save; the amount stays unverified.','muted'));return wrap;
}
// Cloud AI is opt-in. This endpoint accepts only product fragments, not photos or full receipts.
function receiptAIEndpoint(value){
 try{const u=new URL(value.trim());if(u.protocol!=='https:'||!u.hostname.endsWith('.onrender.com')||u.username||u.password||u.port||u.search||u.hash||!['/',''].includes(u.pathname))return '';return u.origin+'/identify'}catch{return ''}
}
function aiReceiptLines(items){
 return items.map((i,id)=>({id,text:i.name})).filter(x=>x.text.length<=80&&!/\d{4,}|[\r\n@]|https?:|\b(?:payment|credit|debit|visa|mastercard|amex|account|authorization|auth|approval|transaction|receipt|register|cashier|terminal|membership|loyalty|reward|subtotal|total|tax|change|cash|tender|phone|address|email|www|http)\b/i.test(x.text));
}
function mergeReceiptSuggestions(items,output){
 const suggestions=new Map((Array.isArray(output)?output:[]).filter(s=>s&&Number.isInteger(s.id)&&s.id>=0&&s.id<items.length&&typeof s.name==='string'&&s.name.trim().length>0&&s.name.length<=80&&!/[\r\n@]|\d{4,}/.test(s.name)&&['high','medium','low'].includes(s.confidence)&&typeof s.reason==='string').map(s=>[s.id,s]));
 return items.map((i,id)=>{const suggestion=suggestions.get(id);return suggestion?{...i,name:suggestion.confidence==='low'?i.name:suggestion.name.trim(),receiptOriginal:i.name,receiptAI:{name:suggestion.name.trim(),confidence:suggestion.confidence,reason:suggestion.reason.slice(0,160)}}:i});
}
async function identifyReceiptWithAI(items,endpoint,accessCode,request=window.fetch.bind(window)){
 const url=receiptAIEndpoint(endpoint);if(!url||accessCode.length<24)throw Error('Enter the configured HTTPS Render service URL and beta access code.');
 const lines=aiReceiptLines(items);if(!lines.length)throw Error('No product fragments can be shared. Use standard recognition.');
 const r=await request(url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+accessCode},body:JSON.stringify({items:lines}),signal:AbortSignal.timeout(60000)});
 const d=await r.json();if(!r.ok)throw Error(String(d.error||'AI identification unavailable.').slice(0,180));return mergeReceiptSuggestions(items,d.items);
}
// The exact JPEG shown in the crop preview is the only image sent. Re-encoding
// on a canvas removes original photo metadata. The full original stays local.
async function loadReceiptPhoto(file){
 if(!file||file.size>15*1024*1024||(file.type&&!file.type.startsWith('image/')))throw Error('Choose an image under 15 MB.');
 const url=URL.createObjectURL(file);
 try{
  const image=new window.Image();image.src=url;
  await image.decode();
  if(!image.naturalWidth||!image.naturalHeight)throw Error('Image is unreadable.');
  return image;
 }finally{URL.revokeObjectURL(url)}
}
function renderReceiptCrop(image,edges){
 const [left,top,right,bottom]=edges.map(Number);
 if(edges.some(n=>!Number.isFinite(Number(n))||Number(n)<0||Number(n)>80)||left+right>=90||top+bottom>=90)throw Error('Leave enough of the receipt to read.');
 const w=image.naturalWidth,h=image.naturalHeight,x=Math.round(w*left/100),y=Math.round(h*top/100);
 const cw=w-x-Math.round(w*right/100),ch=h-y-Math.round(h*bottom/100);
 if(cw<40||ch<40)throw Error('Crop is too small.');
 const canvas=document.createElement('canvas'),scale=Math.min(1,3200/Math.max(cw,ch));canvas.width=Math.round(cw*scale);canvas.height=Math.round(ch*scale);
 const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,x,y,cw,ch,0,0,canvas.width,canvas.height);
 let data;for(const quality of [.9,.8,.65,.5]){data=canvas.toDataURL('image/jpeg',quality);if(data.startsWith('data:image/jpeg;base64,')&&data.length<Math.ceil(2*1024*1024/3)*4)return data}
 throw Error('Crop is too large. Narrow the image to the product list or use the local reader.');
}
async function identifyReceiptPhoto(dataURL,access,request=window.fetch.bind(window)){
 if(!dataURL?.startsWith('data:image/jpeg;base64,')||access.length<24)throw Error('Approved crop and AI connection required.');
 const r=await request('https://snapdish-receipt-ai.onrender.com/identify-image',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+access},body:JSON.stringify({mimeType:'image/jpeg',image:dataURL.slice('data:image/jpeg;base64,'.length),consent:true}),signal:AbortSignal.timeout(90000)});
 const d=await r.json();if(!r.ok)throw Error(String(d.error||'Gemini image recognition unavailable.').slice(0,180));
 if(!Array.isArray(d.items))throw Error('Invalid image result.');
 const safe=x=>typeof x==='string'&&x.trim().length>=2&&x.length<=80&&!(/[\r\n@]|\d{4,}|https?:|\b(?:payment|credit|debit|visa|account|phone|address|member|total|tax)\b/i).test(x);
 return d.items.slice(0,30).filter(i=>i&&safe(i.name)&&safe(i.printed)&&['high','medium','low'].includes(i.confidence)).map(i=>({name:i.confidence==='low'?i.printed:i.name,quantity:null,unit:'',receiptOriginal:i.printed,receiptAI:{name:i.name,confidence:i.confidence,reason:'Read directly from the cropped photo. Compare with your purchase.'}}));
}
async function testReceiptAIConnection(endpoint,accessCode,request=window.fetch.bind(window)){
 const url=receiptAIEndpoint(endpoint);if(!url||accessCode.length<24)throw Error('Check the HTTPS Render URL and enter your private beta access code (at least 24 characters).');
 let r;try{r=await request(url.replace(/\/identify$/,'/connect'),{method:'POST',headers:{Authorization:'Bearer '+accessCode},signal:AbortSignal.timeout(60000)})}catch{throw Error('Cannot reach the AI service. Check your internet connection and try again; the free server may be waking up.')}
 if(r.status===401)throw Error('Incorrect beta access code. Use SNAPDISH_BETA_TOKEN, not your Gemini key.');
 if(r.status===503)throw Error('The server is not configured. Check both environment variables in Render.');
 if(r.status===403)throw Error('This app origin is not allowed by the server. Open the published SnapDish website.');
 if(!r.ok)throw Error('Connection test unavailable. Check the service deployment and retry.');
 const d=await r.json();if(d.ok!==true||d.authenticated!==true)throw Error('Unexpected service response. Check the service URL.');
 return true;
}
function setupReceiptScanner(){
 const input=$('receiptPhoto'),raw=$('receiptText'),date=$('receiptDate'),scan=$('scanReceipt'),select=$('selectReceiptCandidates'),endpoint=$('receiptAIEndpoint'),code=$('receiptAICode');
 const connect=$('testReceiptAIConnection'),connection=$('receiptAIConnectionStatus'),feedback=$('receiptAIConnectionFeedback'),remember=$('receiptAIRemember'),forget=$('forgetReceiptAIConnection'),settings=$('receiptAISettings');
 const official='https://snapdish-receipt-ai.onrender.com',key='snapdish-receipt-ai-trusted-v13',cloud=window.snapDishCloudAuth;
 const showConnection=(message,state='idle')=>{
  for(const target of [connection,feedback]){target.textContent=message;target.className='ai-connection-status '+state}
  connect.textContent=state==='pending'?'Connecting…':state==='success'?'Connected — Test again':'Connect & Test';
  connect.setAttribute('aria-busy',state==='pending'?'true':'false');
 };
 const dropSaved=()=>{try{localStorage.removeItem(key)}catch{store(key,null)}};
 const trusted=read(key,null);
 endpoint.value=read('snapdish-receipt-ai-endpoint-v12','')||official;
 if(trusted?.service===official&&typeof trusted.code==='string'&&trusted.code.length>=24){endpoint.value=official;code.value=trusted.code;remember.checked=true}
 let connectionAttempt=0,parsing=false,receiptNeedsCorrection=false;
 const resetConnection=()=>{connectionAttempt++;connect.disabled=false;showConnection('Not connected. Open AI connection settings to connect. Standard recognition is available.');};
 endpoint.oninput=()=>{dropSaved();remember.checked=false;code.value='';resetConnection()};
 code.oninput=()=>{dropSaved();resetConnection()};
 endpoint.onchange=()=>{if(receiptAIEndpoint(endpoint.value))store('snapdish-receipt-ai-endpoint-v12',endpoint.value)};
 remember.onchange=()=>{if(!remember.checked){dropSaved();return}if(receiptAIEndpoint(endpoint.value)!==official+'/identify'){remember.checked=false;showConnection('Remembering access is available only for the official SnapDish service.','error')}};
 const persistTrusted=(service,access)=>{if(!remember.checked){dropSaved();return true}if(receiptAIEndpoint(service)!==official+'/identify'){remember.checked=false;dropSaved();return false}return store(key,{service:official,code:access})};
 resetConnection();
 connect.onclick=async()=>{
  const attempt=++connectionAttempt,service=endpoint.value,access=code.value;
  if(!receiptAIEndpoint(service)||access.length<24){showConnection('Enter a valid Render URL and your private beta access code (at least 24 characters).','error');return false}
  connect.disabled=true;showConnection('Connecting. The free server may take a minute to wake up.','pending');
  try{await testReceiptAIConnection(service,access);if(attempt!==connectionAttempt)return false;store('snapdish-receipt-ai-endpoint-v12',service);const saved=persistTrusted(service,access);showConnection(saved?'Connected! Beta access verified. Gemini will assist when you read receipts.':'Connected for this session. Could not save access on this device.','success');return true}
  catch(e){if(attempt===connectionAttempt){showConnection(e.message,'error');if(e.message.includes('Incorrect beta access code')){dropSaved();remember.checked=false}}return false}
  finally{if(attempt===connectionAttempt)connect.disabled=false}
 };
 forget.onclick=()=>{dropSaved();remember.checked=false;code.value='';resetConnection();showConnection('Disconnected. Saved access code removed from this device.');};
 const cropPanel=$('receiptCropPanel'),cropPreview=$('receiptCropPreview'),cropConsent=$('receiptCropConsent'),localOnly=$('receiptLocalOnly'),edges=['receiptCropLeft','receiptCropTop','receiptCropRight','receiptCropBottom'].map($);
 const nativeLocal=window.snapDishNativeLocalOnly===true,consentKey='snapdish-cloud-consent-v1';
 let cloudAllowed=!!read(consentKey,false);
 const cloudStatus=$('cloudAuthStatus'),enable=$('cloudAuthEnable'),del=$('cloudDeleteIdentity');
 function localMode(){localOnly.checked=true;scan.textContent='Read receipt on this device';cropConsent.checked=false;cropPanel.hidden=true;}
 if(nativeLocal){localMode();localOnly.disabled=true;settings.hidden=true;connection.hidden=true;$('receiptAccount').hidden=false;cloudStatus.textContent='This native release candidate uses local receipt recognition only. AI receipt access is available in the web beta.';}
 else if(cloud){
  const account=$('receiptAccount'),retry=$('cloudAuthRetry'),google=$('cloudGoogleSignIn'),signOut=$('cloudSignOut');
  account.hidden=false;
  function showConsent(){enable.hidden=false;retry.hidden=google.hidden=signOut.hidden=del.hidden=true;settings.hidden=connection.hidden=true;cloudStatus.textContent='Local recognition is available. Enable optional AI access to create or restore a Firebase guest identity for receipt recognition.';localMode();}
  cloud.subscribe(state=>{
   if(!cloudAllowed){showConsent();return}
   cloudStatus.textContent=state.message;enable.hidden=true;retry.hidden=state.mode!=='error';google.hidden=!state.guest;signOut.hidden=!state.member;del.hidden=!state.enabled;
   settings.hidden=state.enabled||state.mode!=='beta';connection.hidden=state.enabled||state.mode!=='beta';
   if(state.mode==='beta'&&remember.checked&&code.value)connect.onclick();
  });
  enable.onclick=async()=>{if(!confirm('Enable AI receipt access? Firebase creates or restores an identity for access and usage limits. Your pantry stays on this device. Receipt content is shared only after your separate approval.'))return;if(!store(consentKey,true)){cloudStatus.textContent='Could not save the AI preference. Local recognition remains available.';return}cloudAllowed=true;localOnly.checked=false;cropPanel.hidden=!cropImage;scan.textContent='Read receipt with Gemini AI';enable.hidden=true;await cloud.initialize();};
  retry.onclick=()=>cloud.retry();
  google.onclick=async()=>{google.disabled=true;try{await cloud.signInGoogle()}catch(e){cloudStatus.textContent=e.message}finally{google.disabled=false}};
  signOut.onclick=async()=>{signOut.disabled=true;try{await cloud.signOut()}catch{cloudStatus.textContent='Could not sign out. Try again.'}finally{signOut.disabled=false}};
  del.onclick=async()=>{if(!confirm('Delete your Firebase AI identity and disconnect? Pantry and saved meals remain on this device. Future AI use requires enabling access again.'))return;del.disabled=true;try{await cloud.deleteIdentity();cloudAllowed=false;store(consentKey,false);dropSaved();code.value='';showConsent();cloudStatus.textContent='AI identity deleted. Local recognition remains available.'}catch(e){cloudStatus.textContent=e.message}finally{del.disabled=false}};
  if(cloudAllowed)cloud.initialize();else showConsent();
 }else if(remember.checked&&code.value)connect.onclick();
 let cropImage=null,cropData='',photoAttempt=0;
 const supportsCrop=typeof window.Image==='function'&&typeof URL.createObjectURL==='function';
 function resetCrop(){photoAttempt++;cropImage=null;cropData='';cropConsent.checked=false;cropPreview.removeAttribute?.('src');cropPanel.hidden=true;}
 function updateCrop(){
  cropConsent.checked=false;cropData='';cropPreview.removeAttribute?.('src');if(!cropImage)return;
  try{cropData=renderReceiptCrop(cropImage,edges.map(e=>e.value));cropPreview.src=cropData;status('receiptStatus','Review this exact crop. Remove any personal or payment details before approving.')}
  catch(e){status('receiptStatus',e.message)}
 }
 for(const edge of edges)edge.oninput=updateCrop;
 localOnly.onchange=()=>{if(nativeLocal||(cloud&&!cloudAllowed)){localMode();return}cropPanel.hidden=localOnly.checked||!cropImage;cropConsent.checked=false;scan.textContent=localOnly.checked?'Read receipt on this device':'Read receipt with Gemini AI';};
 input.onchange=async()=>{
  if(parsing)return;resetCrop();receiptNeedsCorrection=false;raw.value='';date.value='';
  if(!input.files[0])return;
  if(!supportsCrop){status('receiptStatus','Photo selected. Tap Read receipt with Gemini AI.');return}
  const attempt=photoAttempt;status('receiptStatus','Preparing a private crop preview...');
  try{const image=await loadReceiptPhoto(input.files[0]);if(attempt!==photoAttempt)return;cropImage=image;for(const edge of edges)edge.value='0';cropPanel.hidden=localOnly.checked;updateCrop();if(localOnly.checked)status('receiptStatus','Photo selected for local recognition.');}
  catch(e){if(attempt===photoAttempt)status('receiptStatus','Could not open this photo for cropping. Retake as a JPEG or choose the local reader.');}
 };
 raw.oninput=()=>{receiptNeedsCorrection=false;date.value=parseReceiptText(raw.value).purchaseDate;if(raw.value.trim()){input.value='';resetCrop()}status('receiptStatus','Text updated. Tap Read receipt with Gemini AI.')};
 function createReceiptCandidates(items,purchase,aiUsed=false,prefix=''){
  const proposals=items.map(i=>({...i,purchase_date:purchase,recorded:day(),location:'Grocery receipt',confidence:'low',visual_evidence:aiUsed?'AI-assisted receipt candidate - confirm actual product':'Receipt text candidate - verify on package',selected:false}));
  const skipped=mergeScanInbox(proposals);drawCandidates();stats();raw.value='';date.value='';input.value='';resetCrop();
  status('receiptStatus',prefix+(items.length-skipped)+' proposed item(s)'+(aiUsed?' with AI assistance':' using standard recognition')+'. '+skipped+' duplicate/full inbox entries skipped. Review product names, date and amounts below before approving.');
  select.hidden=!candidates.some(c=>c.location==='Grocery receipt');
 }
 scan.onclick=async()=>{
  if(parsing||busy)return;
  const f=input.files[0];if(!raw.value.trim()&&!f)return status('receiptStatus','Choose a receipt photo or paste receipt text.');
  if(!raw.value.trim()&&f&&(f.size>15*1024*1024||f.type&&!f.type.startsWith('image/')))return status('receiptStatus','Choose a receipt photo under 15 MB, not a document.');
  parsing=true;busy=true;controls();scan.disabled=input.disabled=raw.disabled=date.disabled=true;
  try{
   if(!raw.value.trim()&&f&&supportsCrop&&!localOnly.checked){
    if(!cropData||!cropConsent.checked)return status('receiptStatus','Crop and review the photo, then check the permission box before reading.');
    const approvedCrop=cropData;
    status('receiptStatus','Connecting to Gemini image recognition...');
    let access='';try{access=cloudAllowed?await cloud?.getToken()||'':''}catch{}
    if(!access&&receiptAIEndpoint(endpoint.value)===official+'/identify')access=code.value;
    if(access.length<24)return status('receiptStatus','AI is not connected. Retry the connection or use the local reader.');
    if(approvedCrop!==cropData||!cropConsent.checked||localOnly.checked)return status('receiptStatus','Crop changed. Review and approve it again.');
    status('receiptStatus','Gemini is reading your approved crop...');
    try{const items=await identifyReceiptPhoto(approvedCrop,access);if(!items.length)return status('receiptStatus','No legible grocery products found. Try a clearer crop or the local reader.');createReceiptCandidates(items,validDay(date.value)&&date.value<=day()?date.value:'',true,'Gemini image recognition: ');return}
    catch(e){status('receiptStatus','Image recognition unavailable: '+e.message+' Retry or use the local reader.');return}
    finally{cropConsent.checked=false}
   }
   if(!raw.value.trim()&&f){status('receiptStatus','Reading receipt photo on your device...');let confidence;raw.value=await receiptOCR(f,m=>status('receiptStatus',m),loadReceiptEngine,c=>{confidence=c});date.value=parseReceiptText(raw.value).purchaseDate;receiptNeedsCorrection=!receiptQuality(raw.value,confidence).ok;}
   if(receiptNeedsCorrection){raw.closest?.('details')?.setAttribute('open','');return status('receiptStatus','The photo was not readable enough. Nothing was sent to Gemini or added to your pantry. Retake a close, straight photo in good light, or correct the extracted text below and try again.');}
   if(!raw.value.trim())return status('receiptStatus','No readable text. Retake in good light or paste receipt text.');
   const result=parseReceiptText(raw.value),purchase=validDay(date.value)&&date.value<=day()?date.value:'';
   if(!result.items.length)return status('receiptStatus','No item lines found. Try a clearer photo or paste text with printed prices.');
   const lines=aiReceiptLines(result.items),attempt=connectionAttempt;
   let service=endpoint.value,access=code.value,publicAuth=false;
   if(cloud&&cloudAllowed&&!localOnly.checked&&!nativeLocal){try{status('receiptStatus','Connecting to AI receipt service…');const session=await cloud.getToken();if(session){service=official;access=session;publicAuth=true}}catch{}}
   
   let prefix='';
   if(localOnly.checked||nativeLocal||(cloud&&!cloudAllowed)){prefix='Local recognition only. ';}
   else if(!receiptAIEndpoint(service)||access.length<24){settings.open=true;prefix='AI not connected. ';}
   else if(!lines.length){prefix='No product fragments could safely be shared. ';}
   else if(!confirm('Use Gemini to identify these product-name fragments? Google may use free-tier requests to improve products. No photo, date, price or quantities are sent. Check for personal information. Cancel uses standard recognition instead.\n\n'+lines.map(l=>l.text).join('\n'))){prefix='AI sharing declined. ';}
   else {
    status('receiptStatus','Gemini is identifying grocery items. This may take a minute...');
    try{const items=await identifyReceiptWithAI(result.items,service,access);if(!publicAuth&&attempt===connectionAttempt){persistTrusted(service,access);showConnection('Connected! Gemini returned receipt suggestions.','success')}createReceiptCandidates(items,purchase,true);return}
    catch(e){if(!publicAuth&&attempt===connectionAttempt){showConnection(e.message,'error');if(e.message.includes('Invalid beta access code')){dropSaved();remember.checked=false}}prefix='AI unavailable: '+e.message+' '}
   }
   createReceiptCandidates(result.items,purchase,false,prefix);
  }catch(e){status('receiptStatus','Could not read the image. '+e.message+' You can paste or type receipt text instead.')}
  finally{parsing=false;busy=false;scan.disabled=input.disabled=raw.disabled=date.disabled=false;controls()}
 };
 select.onclick=()=>{for(const c of candidates)if(c.location==='Grocery receipt')c.selected=true;drawCandidates();status('receiptStatus','Receipt items selected. Deselect any incorrect item before adding to pantry review.')};
}
function setupGrocery(){
 $('barcodePhoto').onchange=async()=>{const f=$('barcodePhoto').files[0];if(!f)return;status('barcodeStatus','Reading barcode photo...');try{const code=await SnapBarcode.decodeFile(f);if(code){$('barcodeCode').value=code;status('barcodeStatus','Detected '+code+'. Compare with the printed digits.')}else status('barcodeStatus','No barcode found. Retake closer or type the printed digits.')}catch(e){status('barcodeStatus',e.message)}};
 $('lookupBarcode').onclick=async()=>{const code=$('barcodeCode').value.trim();if(!SnapValid(code))return status('barcodeStatus','Enter valid UPC/EAN digits.');try{$('lookupBarcode').disabled=true;const cached=cachedProduct(code),d=cached?.product||await groceryCall({action:'lookup',code});if($('barcodeCode').value.trim()!==code)return;if(d.found){lastBarcodeProduct={code,data:d,cachedAt:cached?.verifiedAt};$('barcodeName').value=d.name;status('barcodeStatus','Found '+d.name+'. Add to scan review to see full product details.')}else {lastBarcodeProduct=null;status('barcodeStatus','No product found. Type a name manually.')}}catch(e){status('barcodeStatus',e.message+' You can enter a name manually.')}finally{$('lookupBarcode').disabled=false}};
 $('addBarcode').onclick=()=>{const code=$('barcodeCode').value.trim(),qty=Number($('mobilePackages').value);if(!Number.isInteger(qty)||qty<1||qty>99)return status('barcodeStatus','Enter 1 to 99 packages.');const error=addGroceryCandidate(code,$('barcodeName').value.trim(),day(),{packages:qty});status('barcodeStatus',error||'Added to scan review. Verify the product name, storage and quantity.');if(!error){const c=candidates[candidates.length-1];if(lastBarcodeProduct?.code===code){c.product=lastBarcodeProduct.data;c.productCachedAt=lastBarcodeProduct.cachedAt;saveScanInbox();drawCandidates()}lastBarcodeProduct=null;$('barcodeCode').value='';$('barcodeName').value='';$('barcodePhoto').value='';$('mobilePackages').value='1';if(!c.product?.found)lookupCandidate(c);mobileAdvance()}};
 $('pairPhone').onclick=async()=>{try{$('pairPhone').disabled=true;drawPhoneState(await groceryCall({action:'pair'}))}catch(e){status('phoneStatus',e.message)}finally{$('pairPhone').disabled=false}};
 $('copyPhoneLink').onclick=async()=>{const link=$('phoneLink').value;if(!link)return;try{await navigator.clipboard.writeText(link);status('phoneStatus','Pairing link copied. Open it on your phone.')}catch{$('phoneLink').select();status('phoneStatus','Link selected. Copy it and open on your phone.')}};
 $('stopPhone').onclick=async()=>{try{drawPhoneState(await groceryCall({action:'stop'}))}catch(e){status('phoneStatus',e.message)}};
 $('importPhone').onclick=async()=>{if(groceryBusy)return;groceryBusy=true;try{await importPhoneScans()}catch(e){status('phoneStatus',e.message)}finally{groceryBusy=false}};
 setupReceiptScanner();
 $('learnHistory').checked=read('snapdish-history-personalization-v9',false);
 $('learnHistory').onchange=()=>{store('snapdish-history-personalization-v9',$('learnHistory').checked);historyStatus();resetRecipes();resetOnline();drawFavorites()};historyStatus();drawFavorites();
 $('saveBackgroundReminders').onclick=()=>{backgroundEnabled=true;store('snapdish-background-v9',true);queueReminderSync()};
 $('disableBackgroundReminders').onclick=async()=>{backgroundEnabled=false;store('snapdish-background-v9',false);try{await reminderChain;await groceryCall({enabled:false,items:[]},'reminders');status('backgroundStatus','Background snapshot disabled and cleared.')}catch(e){status('backgroundStatus','Could not clear the server file. Retry while the server is running.')}};
 if(typeof window!=='undefined'){queueReminderSync();groceryCall({action:'state'}).then(drawPhoneState).catch(()=>{});}
}

setupPreferences();setupNav();drawPlanner();drawInsights();drawEvaluation();
drawCoverage();
drawDraft(false);stats();drawMetrics();providerChanged();drawCandidates();sweepInventory();setupLifecycleTimer();setupGrocery();
providerChanged();setupMobileExtras();






















let mobileFiles=[],mobileIndex=0,mobileWorking=false;
function mobileBusy(state){mobileWorking=state;for(const id of ['mobileBatch','barcodePhoto','addBarcode','mobileSkip','lookupBarcode','barcodeCode','barcodeName','mobilePackages'])$(id).disabled=state}
async function mobileLoad(){lastBarcodeProduct=null;$('barcodeCode').value='';$('barcodeName').value='';$('mobilePackages').value='1';
 if(mobileIndex>=mobileFiles.length){$('mobileBatchProgress').textContent=mobileFiles.length?'Batch complete. Review your scanned products.':'Ready to scan another product.';mobileFiles=[];mobileIndex=0;$('mobileBatch').value='';$('mobileSkip').hidden=true;return}
 $('mobileSkip').hidden=false;$('mobileBatchProgress').textContent='Photo '+(mobileIndex+1)+' of '+mobileFiles.length;mobileBusy(true);
 try{const code=await SnapBarcode.decodeFile(mobileFiles[mobileIndex]);if(code){$('barcodeCode').value=code;status('barcodeStatus','Barcode read. Confirm digits and packages before adding.')}else status('barcodeStatus','No barcode detected. Type digits or skip this photo.')}catch(e){status('barcodeStatus',e.message)}finally{mobileBusy(false)}
}
function mobileAdvance(){if(mobileFiles.length){mobileIndex++;mobileLoad()}else status('mobileBatchProgress','Ready for the next scan.')}
function setupMobileExtras(){
 $('mobileBatch').onchange=()=>{if(mobileWorking)return;mobileFiles=Array.from($('mobileBatch').files).slice(0,30);mobileIndex=0;mobileLoad()};
 $('mobileSkip').onclick=()=>{if(!mobileWorking)mobileAdvance()};
 const camera=$('barcodePhoto').onchange;$('barcodePhoto').onchange=async()=>{if(mobileWorking)return;mobileFiles=[];mobileIndex=0;$('mobileBatch').value='';$('mobileSkip').hidden=true;lastBarcodeProduct=null;$('barcodeCode').value='';$('barcodeName').value='';$('mobilePackages').value='1';await camera()};
 $('clearMobileData').onclick=()=>{if(!confirm('Delete all local SnapDish pantry data, scan history, barcode cache and preferences? This does not delete your Firebase identity; use Delete AI identity first if desired. This cannot be undone.'))return;for(const key of Object.keys(localStorage))if(key.startsWith('snapdish-'))localStorage.removeItem(key);location.hash='home';location.reload()};
}
