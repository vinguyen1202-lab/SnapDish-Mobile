import {normalize,validateInventory,eligible,validatePlan} from './logic.mjs';
const R=(title,cuisine,prep,cook,ingredients,steps)=>({title,cuisine,category:'Everyday meals',servings:2,preparation_minutes:prep,cooking_minutes:cook,ingredients:ingredients.map(([name,quantity])=>({name,quantity})),steps});
export const library=[
 R('Lemon chickpea rice bowl','Greek',10,25,[['rice','1 cup'],['chickpeas','1 cup'],['spinach','2 cups'],['lemon','1/2']],['Rinse the rice and cook according to the package in water.','Drain and rinse cooked chickpeas. Wash spinach and wilt it in a pan with a little water.','Warm the chickpeas until steaming, divide the rice into bowls, and top with spinach, chickpeas and lemon juice.']),
 R('Carrot and chickpea stew','Moroccan',10,20,[['carrots','2 each'],['chickpeas','1 cup'],['tomatoes','2 each'],['garlic','2 cloves']],['Wash and slice carrots and tomatoes; mince garlic.','Simmer carrots, tomatoes and garlic with enough water to cover until carrots are tender.','Stir in cooked, drained chickpeas and simmer until everything is heated through.']),
 R('Tomato garlic pasta','Italian',10,20,[['pasta','200 g'],['tomatoes','3 each'],['garlic','2 cloves'],['olive oil','1 tbsp']],['Cook pasta in water according to package directions.','Chop tomatoes and mince garlic. Warm olive oil in a pan and cook garlic briefly. Add tomatoes and simmer until soft.','Drain pasta, toss with tomato sauce, heat through, and divide between two bowls.']),
 R('Spinach and tomato egg skillet','American',5,15,[['eggs','4 each'],['spinach','2 cups'],['tomatoes','2 each']],['Wash and chop tomatoes and spinach.','Soften the tomatoes in a nonstick skillet with a splash of water, then add spinach.','Beat eggs, pour into the skillet and stir over medium heat until the eggs are completely set. Divide into two portions.']),
 R('Tomato and egg rice bowl','Chinese',10,25,[['rice','1 cup'],['eggs','4 each'],['tomatoes','2 each'],['garlic','2 cloves']],['Cook rice in water according to the package. Wash and chop tomatoes and mince garlic.','Soften the tomatoes and garlic in a nonstick pan with a splash of water.','Beat eggs and stir into the tomatoes until fully set, then serve over the rice.']),
 R('Ginger vegetable rice soup','Vietnamese',10,30,[['rice','1/2 cup'],['carrots','2 each'],['ginger','1 tbsp'],['spinach','2 cups']],['Rinse rice; wash and chop carrots and spinach. Peel and grate ginger.','Simmer rice, ginger and carrots in water until rice and carrots are tender; add water as needed for a soup consistency.','Stir in spinach until wilted and serve hot in bowls.']),
 R('Tomato lentil simmer','Indian',10,30,[['lentils','1 cup'],['tomatoes','2 each'],['garlic','2 cloves'],['ginger','1 tbsp']],['Rinse lentils and check for debris. Chop tomatoes and mince garlic and ginger.','Simmer the lentils in water according to their package until tender, adding tomatoes, garlic and ginger.','Stir until thickened and heated through; divide into two bowls.']),
 R('Sesame vegetable rice','Japanese',10,25,[['rice','1 cup'],['carrots','2 each'],['spinach','2 cups'],['sesame oil','1 tsp']],['Cook rice according to the package directions. Wash and finely slice carrots and spinach.','Steam carrots until tender, then add spinach until wilted.','Combine cooked rice and vegetables, drizzle with sesame oil and divide into bowls.']),
 R('Black bean tomato tacos','Mexican',10,10,[['tortillas','4 each'],['black beans','1 cup'],['tomatoes','2 each'],['lime','1 each']],['Wash and dice tomatoes and cut lime. Drain and rinse cooked black beans.','Warm beans in a pan with a splash of water until steaming; warm tortillas according to package directions.','Fill the tortillas with beans and tomatoes, then squeeze lime over the filling.']),
 R('Peanut lime noodles','Thai',10,15,[['noodles','200 g'],['peanut butter','2 tbsp'],['lime','1 each'],['carrots','2 each']],['Cook noodles according to package instructions. Wash and grate carrots.','Whisk peanut butter with lime juice and a little warm cooking water to make a sauce.','Drain noodles, toss with the sauce and carrots, then divide between two bowls.']),
 R('Tomato cucumber chickpea salad','Greek',10,0,[['chickpeas','1 cup'],['tomatoes','2 each'],['cucumber','1 each'],['lemon','1/2']],['Rinse and drain cooked chickpeas; wash the vegetables.','Dice tomatoes and cucumber.','Toss vegetables and chickpeas with lemon juice, and serve immediately or refrigerate promptly.']),
 R('Potato carrot mash','British',10,25,[['potatoes','3 each'],['carrots','2 each'],['olive oil','1 tbsp']],['Wash and cut potatoes and carrots into small pieces.','Boil in water until both vegetables are tender, then drain.','Mash with olive oil, adjust texture with a splash of cooking water if needed, and divide into portions.'])
];
const aliases=s=>normalize(s).replace(/^fresh /,'').replace(/\b(eggs|carrots|tomatoes|potatoes|tortillas|lemons|limes|cucumbers)\b/g,x=>({eggs:'egg',carrots:'carrot',tomatoes:'tomato',potatoes:'potato',tortillas:'tortilla',lemons:'lemon',limes:'lime',cucumbers:'cucumber'}[x]));
const inventory=(raw,restrictions)=>raw.length?eligible(validateInventory(raw),restrictions):[];
const excluded=(r,restrictions)=>restrictions.split(',').map(normalize).filter(Boolean).some(x=>r.ingredients.some(i=>normalize(i.name).includes(x)));
function adapt(r,stock){const ingredients=r.ingredients.map(i=>{const match=stock.find(x=>aliases(x.name)===aliases(i.name));return {...i,name:match?.name||i.name,inPantry:!!match}});return {...r,ingredients,matched:ingredients.filter(i=>i.inPantry).length,missing:ingredients.filter(i=>!i.inPantry).length,instructions:r.steps.join('\n'),source:'',image:''}}
export function findLocalRecipes(b){
 if(!b.confirmed)throw Error('Confirm your pantry first.');
 const stock=inventory(b.inventory||[],b.restrictions||''), prior=b.prior_titles||[],prefs=b.preferences||{};
 const meals=library.filter(r=>!prior.includes(r.title)&&!excluded(r,b.restrictions||'')&&(!prefs.maxMinutes||r.preparation_minutes+r.cooking_minutes<=prefs.maxMinutes)&&(!prefs.simple||r.ingredients.length<=6)).map(r=>adapt(r,stock)).filter(r=>!r.missing).slice(0,3).map(r=>({...r,ingredients:r.ingredients.map(({name,quantity})=>({name,quantity}))}));
 if(!meals.length)return {meals:[],mode:'demo',attempts:1};return {...validatePlan({meals},stock),mode:'demo',attempts:1};
}
export function browseLocalRecipes(b){
 const stock=inventory(b.inventory||[],b.restrictions||''),query=normalize(b.query||''),cuisine=b.cuisine||'Any';
 const recipes=library.filter(r=>(cuisine==='Any'||r.cuisine===cuisine)&&(!query||normalize(r.title).includes(query))&&!excluded(r,b.restrictions||'')).map(r=>adapt(r,stock)).sort((a,b)=>b.matched-a.matched||a.missing-b.missing);
 const page=Number(b.page)||1;return {recipes:recipes.slice((page-1)*12,page*12),page,total:recipes.length,hasMore:page*12<recipes.length,partialFailures:0};
}

 // A packaged salmon product is not assumed to be raw or ready to eat. Only the exact
 // confirmed product is used; the package governs preparation and storage.
 export function weeklyLocalRecipes(b){
  const restriction=typeof b.restrictions==='string'?b.restrictions:'', stock=inventory(b.inventory||[],restriction);
  const packaged=stock.filter(i=>/\bblackened\s+(?:atlantic\s+)?salmon\b/i.test(i.name));
  const extra=packaged.flatMap(({name})=>[
   R('Blackened salmon rice bowl','American',10,20,[[name,'2 portions'],['rice','1 cup'],['spinach','2 cups']],['Check the salmon label, storage history and use-by date. Prepare the exact packaged salmon according to its label; do not assume it is ready to eat. If raw, cook to 145°F (63°C) internally.','Cook the rice in water according to its package. Wash spinach and wilt in a pan with a little water.','Divide the rice and spinach into two bowls and add the prepared salmon. Serve promptly.']),
   R('Blackened salmon and cucumber salad','American',10,15,[[name,'2 portions'],['cucumber','1 each'],['lemon','1 each']],['Check the salmon label and storage history. Prepare it according to its label; if raw, cook to 145°F (63°C) internally.','Wash and slice cucumber. Wash and cut lemon.','Divide the cucumber and prepared salmon into two servings, squeeze lemon over the top and serve promptly.'])
  ]);
  const cuisine=b.cuisine||'Any';
  return {recipes:[...extra.map(r=>({...r,packageSpecific:true})),...library].filter(r=>(cuisine==='Any'||r.cuisine===cuisine)&&!excluded(r,restriction)).map(r=>adapt(r,stock)).sort((a,b)=>b.matched-a.matched||a.missing-b.missing),sourceProvider:'Offline fallback'};
 }
