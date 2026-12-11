export function validBarcode(code){return typeof code==='string'&&/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(code)&&[...code].reverse().reduce((s,v,i)=>s+Number(v)*(i%2?3:1),0)%10===0}
// Only the barcode is sent to the public catalog; preserve its leading zero.
const catalogText=(value,limit)=>typeof value==='string'?value.trim().replace(/\s+/g,' ').slice(0,limit):'';
function catalogImage(value){try{const u=new URL(value);return u.protocol==='https:'&&u.hostname==='images.openfoodfacts.org'&&!u.username&&!u.password&&!u.port?u.href:''}catch{return ''}}
export async function lookupBarcode(code,request=fetch){
 if(!validBarcode(code))throw Error('Barcode checksum is invalid.');
 const fields='code,product_name,product_name_en,generic_name,generic_name_en,brands,quantity,serving_size,categories,categories_tags,ingredients_text,ingredients_text_en,image_front_small_url,image_front_url,allergens_tags';
 const url='https://world.openfoodfacts.org/api/v2/product/'+code+'?fields='+fields+'&lc=en';
 let r;try{r=await request(url,{headers:{'User-Agent':'SnapDish-MobilePrototype/0.11.0 (local development prototype)'},signal:AbortSignal.timeout(10000),redirect:'error'})}catch{throw Error('Product database unavailable. Try again or search the barcode online.')}
 if(r.status===404)return {found:false};if(!r.ok)throw Error('Product database unavailable. Try again or enter the name manually.');
 const d=await r.json(),p=d.product,name=catalogText(p?.product_name_en||p?.product_name,80);
 if(d.status!==1||!p||!name)return {found:false};
 const reported=String(p.code||d.code||code);
 if(!validBarcode(reported)||reported.padStart(14,'0')!==code.padStart(14,'0'))return {found:false,mismatch:true};
 const category=catalogText(p.categories,240)||((Array.isArray(p.categories_tags)?p.categories_tags:[]).filter(x=>typeof x==='string'&&x.startsWith('en:')).slice(-3).map(x=>x.slice(3).replaceAll('-',' ')).join(', '));
 const brand=catalogText(p.brands,100),generic=catalogText(p.generic_name_en||p.generic_name,240);
 const description=generic||[name,brand?'by '+brand:'',category?'Catalog categories: '+category+'.':''].filter(Boolean).join(' ');
 return {found:true,name,brand,packageSize:catalogText(p.quantity,50),servingSize:catalogText(p.serving_size,80),description,category,ingredients:catalogText(p.ingredients_text_en||p.ingredients_text,1200),allergens:(Array.isArray(p.allergens_tags)?p.allergens_tags:[]).filter(x=>typeof x==='string'&&x.startsWith('en:')).slice(0,20).map(x=>x.slice(3).replaceAll('-',' ')).join(', '),image:catalogImage(p.image_front_small_url)||catalogImage(p.image_front_url),barcode:reported,source:'Open Food Facts',sourceUrl:'https://world.openfoodfacts.org/product/'+reported};
}

