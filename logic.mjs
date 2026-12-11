export const SAMPLE = [{name:'Rice',date:''},{name:'Spinach',date:''},{name:'Carrots',date:''},{name:'Chickpeas',date:''},{name:'Lemon',date:''}];
export const dateToday = () => (()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')})();
export function validateInventory(items, today = dateToday()) {
  if (!Array.isArray(items) || items.length < 1 || items.length > 30) throw Error('Confirm 1–30 ingredients.');
  const seen = new Set();
  return items.map(item => {
    const name = String(item?.name ?? '').trim();
    const date = String(item?.date ?? '');
    if (!name || name.length > 80 || /[\x00-\x1f]/.test(name)) throw Error('Use a valid ingredient name (1–80 characters).');
    if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date)) throw Error('Enter a valid date.');
    if (seen.has(name.toLowerCase())) throw Error('Combine duplicate ingredients.');
    seen.add(name.toLowerCase());
    const quantity=item?.quantity;
    if(quantity!=null&&quantity!==''&&(typeof quantity!=='number'||!Number.isFinite(quantity)||quantity<0||quantity>100000||!['each','g','kg','oz','lb','ml','l','cup','tbsp','tsp','clove','can','bunch','slice','package'].includes(item.unit)))throw Error('Enter a valid quantity and unit.');
    return { name, date, excluded: Boolean(item?.hold || quantity===0 || (date && date <= today)),...(quantity!=null&&quantity!==''?{quantity,unit:item.unit}:{}) };
  });
}
export const normalize = s => s.toLowerCase().trim();
export function eligible(inventory, restrictions = '') {
  const excluded = restrictions.split(',').map(normalize).filter(Boolean);
  return inventory.filter(i => !i.excluded && !excluded.some(x => normalize(i.name).includes(x))).sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999'));
}
export function validatePlan(data, inventory) {
  if (!data || !Array.isArray(data.meals) || !data.meals.length || data.meals.length > 3) throw Error('Meal response has an invalid shape.');
  const allowed = new Set(inventory.map(i => normalize(i.name)));
  for (const m of data.meals) {
    if (!m || typeof m.title !== 'string' || !m.title.trim() || m.title.length>120 || !Array.isArray(m.ingredients) || !m.ingredients.length || m.ingredients.length>15 || !Array.isArray(m.steps) || m.steps.length<3 || m.steps.length>10 || !m.steps.every(x=>typeof x==='string'&&x.trim()&&x.length<=500) || !Number.isInteger(m.servings)||m.servings<1||m.servings>8||!Number.isInteger(m.preparation_minutes)||m.preparation_minutes<0||m.preparation_minutes>180||!Number.isInteger(m.cooking_minutes)||m.cooking_minutes<0||m.cooking_minutes>180) throw Error('Meal response has invalid fields. A complete recipe needs servings, times, ingredients and 3-10 steps.');
    if (!m.ingredients.every(x=>x&&typeof x.name==='string'&&allowed.has(normalize(x.name)))) throw Error('Meal response includes an unconfirmed ingredient.');
    if (!m.ingredients.every(x=>typeof x.quantity==='string'&&x.quantity.trim()&&x.quantity.length<=60)) throw Error('Meal response is missing ingredient quantities.');
    if (new Set(m.ingredients.map(x=>normalize(x.name))).size!==m.ingredients.length) throw Error('Meal response repeats an ingredient.');
    if (m.steps.some(x=>/(?:store|keep|leave).{0,80}(?:room temperature|on the counter|overnight outside)/i.test(x))) throw Error('Meal response contains questionable storage instructions.');
  }
  return data;
}
export function demoPlan(items, restrictions) {
  const names = items.map(i=>normalize(i.name));
  const ing=(name,quantity)=>({name,quantity});
  const recipes = [
    {title:'Chickpea & spinach rice bowl',servings:2,preparation_minutes:10,cooking_minutes:20,ingredients:[ing('Rice','1 cup dry'),ing('Chickpeas','1 cup cooked'),ing('Spinach','2 cups'),ing('Lemon','1/2')],steps:['Rinse the rice under running water.','Cook the rice in water according to package directions.','Wash spinach and drain cooked chickpeas.','Heat chickpeas with a splash of water in a pan, then add spinach and stir until wilted.','Divide rice into two bowls, top with chickpeas and spinach, and squeeze lemon over each bowl.']},
    {title:'Carrot & chickpea bowl',servings:2,preparation_minutes:10,cooking_minutes:15,ingredients:[ing('Carrots','2 medium'),ing('Chickpeas','1 cup cooked'),ing('Lemon','1/2')],steps:['Wash carrots and slice into thin rounds.','Simmer carrots in water until tender, then drain.','Rinse and drain cooked chickpeas.','Combine chickpeas and carrots in a pan with a splash of water and heat through.','Divide between two bowls and squeeze lemon over each serving.']}
  ];
  const matches=recipes.filter(m=>m.ingredients.every(i=>names.includes(normalize(i.name))));
  if (!matches.length) throw Error('Demo recipes require sample ingredients. Load the sample pantry or select Local Ollama for custom suggestions.');
  if (restrictions && restrictions.trim()) throw Error('Demo mode cannot assess dietary or allergy exclusions. Use local Ollama and independently verify labels, or clear exclusions to explore the sample.');
  return validatePlan({meals:matches},items);
}
export const planSchema = {type:'object',additionalProperties:false,required:['meals'],properties:{meals:{type:'array',items:{type:'object',additionalProperties:false,required:['title','servings','preparation_minutes','cooking_minutes','ingredients','steps'],properties:{title:{type:'string'},servings:{type:'integer'},preparation_minutes:{type:'integer'},cooking_minutes:{type:'integer'},ingredients:{type:'array',items:{type:'object',additionalProperties:false,required:['name','quantity'],properties:{name:{type:'string'},quantity:{type:'string'}}}},steps:{type:'array',items:{type:'string'}}}}}}};
export const scanSchema = {type:'object',additionalProperties:false,required:['items'],properties:{items:{type:'array',items:{type:'string'}}}};




