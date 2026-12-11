import {validateInventory,eligible,normalize} from './logic.mjs';
const BASE='https://forkue.com';
const slugPattern=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const strings=(v,max=300)=>typeof v==='string'?v.trim().slice(0,max):'';
const norm=s=>normalize(s).replace(/^fresh /,'').replace(/\b(eggs|carrots|tomatoes|potatoes|tortillas|lemons|limes|cucumbers)\b/g,x=>({eggs:'egg',carrots:'carrot',tomatoes:'tomato',potatoes:'potato',tortillas:'tortilla',lemons:'lemon',limes:'lime',cucumbers:'cucumber'}[x]));
const same=(a,b)=>norm(a)===norm(b);
const number=(x,min,max)=>Number.isFinite(x)&&x>=min&&x<=max?x:null;
function slugOf(x){const id=strings(x.id||x.slug,180);if(slugPattern.test(id))return id;try{const u=new URL(x.url);const m=u.pathname.match(/^\/recipe\/([a-z0-9-]+)\/?$/);if(u.origin===BASE&&m&&slugPattern.test(m[1]))return m[1]}catch{}return ''}
function imageUrl(value){try{const u=new URL(value);return u.origin===BASE&&u.pathname.startsWith('/photos/')?u.href:''}catch{return ''}}
// Source ingredient strings are preserved. Only a simple, exact parsed identity counts as a match.
export function parseIngredient(line,stock){
 const original=strings(line,350);if(!original)return null;
 const clean=original.replace(/^[-•]\s*/,'');
 const amount=clean.match(/^((?:[0-9]+(?:[.,][0-9]+)?(?:\s+[0-9]+\/[0-9]+)?|[0-9]+\/[0-9]+|[¼½¾⅓⅔⅛⅜⅝⅞])(?:\s*(?:cups?|tbsps?|tablespoons?|tsps?|teaspoons?|oz|ounces?|lbs?|pounds?|kg|g|grams?|ml|liters?|l|cloves?|cans?|bunch(?:es)?|slices?|pieces?))?)(?:\s+|$)(.*)$/i);
 const rawName=(amount?amount[2]:clean).split(',')[0].trim().replace(/^(?:of\s+)/i,'');
 const name=rawName||clean,match=stock.find(x=>same(x.name,name));
 return {name:match?.name||name,quantity:amount?amount[1]:'Not specified',original,inPantry:!!match};
}
export function mapForkueCard(card,stock,restrictions){
 const slug=slugOf(card),title=strings(card.name,160);
 if(!slug||!title||!Array.isArray(card.ingredients)||!card.ingredients.length||card.ingredients.length>60)return null;
 const ingredients=card.ingredients.map(i=>parseIngredient(i,stock));if(ingredients.some(i=>!i))return null;
 const excluded=restrictions.split(',').map(normalize).filter(Boolean);if(ingredients.some(i=>excluded.some(e=>normalize(i.original).includes(e))))return null;
 const matched=ingredients.filter(i=>i.inPantry).length;
 const license=card.image?.license,credit=strings(card.image?.credit,250);
 const image=license==='CC-BY-4.0'&&credit?imageUrl(card.image?.thumb||card.image?.url):'';
 return {id:slug,title,cuisine:strings(card.cuisine,80)||'Other',category:strings(card.course,80)||'Meal',servings:number(card.servings,1,24),preparation_minutes:number(card.minutes?.prep,0,1440),cooking_minutes:number(card.minutes?.cook,0,1440),total_minutes:number(card.minutes?.total,0,1440),ingredients,matched,missing:ingredients.length-matched,description:strings(card.description,500),sourceProvider:'Forkue',source:BASE+'/recipe/'+slug+'/',embed:BASE+'/embed/recipe/'+slug+'/',image,imageCredit:credit,license:'CC BY 4.0'};
}
export function createOnlineRecipes(request=globalThis.fetch?.bind(globalThis)){
 const cache=new Map(),TTL=15*60*1000;
 async function get(path,params={}){
 const u=new URL(path,BASE);for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);
 const key=u.href,stored=cache.get(key);if(stored&&Date.now()-stored.at<TTL)return stored.data;
 const r=await request(key,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(12000),redirect:'error'});
 if(!r.ok)throw Error('Recipe database unavailable ('+r.status+').');
 const data=await r.json();if(!data||typeof data!=='object')throw Error('Invalid recipe database response.');
 cache.set(key,{at:Date.now(),data});if(cache.size>120)cache.delete(cache.keys().next().value);return data;
 }
 return async b=>{
 const raw=Array.isArray(b.inventory)?b.inventory:[],stock=raw.length?eligible(validateInventory(raw),b.restrictions||''):[],restriction=strings(b.restrictions,150),cuisine=strings(b.cuisine,80)||'Any',query=strings(b.query,80),page=Number(b.page)||1;
 if(!Number.isInteger(page)||page<1||page>100)throw Error('Invalid recipe page.');
 let rows;
 if(b.recommend===true){
  if(!stock.length)throw Error('Save at least one eligible pantry ingredient first.');
  const terms=[...new Set(stock.map(i=>/\bblackened\s+(?:atlantic\s+)?salmon\b/i.test(i.name)?'salmon':i.name))].slice(0,30);
  let primaryError;
  try{rows=(await get('/api/find.php',{have:terms.join(','),pantry:''})).recipes;if(!Array.isArray(rows))throw Error('Unexpected search response');}catch(e){primaryError=e;rows=[];}
  // Static ingredient index is an independent publisher route. Limit to one safe, simple search term.
  if(!rows.length){const key=terms.map(t=>normalize(t).replace(/\s+/g,'-')).find(t=>slugPattern.test(t));
   if(key)try{const data=await get('/open/v1/ingredients/'+key+'.json');if(Array.isArray(data.recipes)&&data.recipes.length){rows=data.recipes;primaryError=null;}}catch{}
   if(primaryError)throw primaryError;
  }
 }else if(query.length>=2)rows=(await get('/api/recipe.php',{q:query})).recipes;
 else rows=(await get('/open/v1/index.json')).recipes;
 if(!Array.isArray(rows))throw Error('Recipe database returned an unexpected result.');
 const seen=new Set();rows=rows.filter(r=>r&&typeof r.name==='string'&&(cuisine==='Any'||normalize(r.cuisine||'').includes(normalize(cuisine)))&&(!b.recommend||!query||normalize(r.name).includes(normalize(query)))&&slugOf(r)&&!seen.has(slugOf(r))&&seen.add(slugOf(r)));
 const size=6,selection=rows.slice((page-1)*size,page*size),cards=[];let failed=0;
 for(let i=0;i<selection.length;i+=3){const results=await Promise.allSettled(selection.slice(i,i+3).map(async x=>mapForkueCard(await get('/open/v1/recipes/'+slugOf(x)+'.json'),stock,restriction)));
 for(const r of results)if(r.status==='fulfilled'){if(r.value)cards.push(r.value)}else failed++}
 if(selection.length&&failed===selection.length)throw Error('Online recipe details unavailable. Try again later.');
 cards.sort((a,b)=>b.matched-a.matched||a.missing-b.missing||a.title.localeCompare(b.title));
 return {recipes:cards,page,total:rows.length,hasMore:page*size<rows.length,partialFailures:failed,sourceProvider:'Forkue'};
 };
}
