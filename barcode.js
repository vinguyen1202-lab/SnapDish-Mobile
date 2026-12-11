/* Offline EAN-13/EAN-8/UPC-A reader. Checksum and repeated scanline agreement required. */
(function(root){
'use strict';
const L=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
const G=L.map(s=>s.split('').reverse().map(c=>c==='0'?'1':'0').join(''));
const R=L.map(s=>s.replace(/[01]/g,x=>x==='0'?'1':'0'));
const parity=['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];
function valid(code){return /^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(code)&&[...code].reverse().reduce((s,v,i)=>s+Number(v)*(i%2?3:1),0)%10===0}
function widths(s){return s.match(/(.)\1*/g).map(x=>x.length)}
const patterns=[...L.map((s,i)=>({i,p:'L',w:widths(s)})),...G.map((s,i)=>({i,p:'G',w:widths(s)})),...R.map((s,i)=>({i,p:'R',w:widths(s)}))];
function digit(a,allowed,scale){let best=null,score=Infinity;const sum=a.reduce((s,x)=>s+x,0);if(sum<scale*5||sum>scale*9)return null;for(const p of patterns){if(!allowed.includes(p.p))continue;const err=a.reduce((s,v,i)=>s+Math.abs(v/sum*7-p.w[i]),0);if(err<score){score=err;best=p}}return score<=1.7?best:null}
function decodeRuns(r,start,n){
 const length=n===13?59:43, a=r.slice(start,start+length);if(a.length!==length||a[0].b!==1)return;
 const w=a.map(x=>x.n),scale=w.reduce((s,x)=>s+x,0)/(n===13?95:67);if(scale<1.1)return;
 const side=n===13?6:4,mid=3+side*4;
 const guards=[0,1,2,mid,mid+1,mid+2,mid+3,mid+4,length-3,length-2,length-1];
 if(guards.some(i=>w[i]<scale*.45||w[i]>scale*1.7))return;
 if((r[start-1]?.n||0)<scale*3||(r[start+length]?.n||0)<scale*3)return;
 let left='',right='',p='';
 for(let i=0;i<side;i++){const d=digit(w.slice(3+i*4,7+i*4),n===13?'LG':'L',scale);if(!d)return;left+=d.i;p+=d.p}
 for(let i=0;i<side;i++){const d=digit(w.slice(mid+5+i*4,mid+9+i*4),'R',scale);if(!d)return;right+=d.i}
 const first=n===13?parity.indexOf(p):0;if(first<0)return;
 const code=(n===13?String(first):'')+left+right;return valid(code)?code:null;
}
function scanLine(samples){let min=255,max=0;for(const v of samples){if(v<min)min=v;if(v>max)max=v}if(max-min<50)return null;
 for(const threshold of [min+(max-min)*.5,min+(max-min)*.36,min+(max-min)*.64]){
  const r=[];for(const v of samples){let b=Number(v<threshold),last=r[r.length-1];if(last&&last.b===b)last.n++;else r.push({b,n:1})}
  for(const runs of [r,r.slice().reverse()])for(let j=1;j<runs.length-43;j++){const c=decodeRuns(runs,j,13)||decodeRuns(runs,j,8);if(c)return c}
 }return null
}
function decodePixels({data,width,height}){
 if(!data||width<64||height<32)return null;const votes=new Map();
 const sample=(x,y)=>{const i=(Math.round(y)*width+Math.round(x))*4;return (data[i]*.299+data[i+1]*.587+data[i+2]*.114)};
 for(const vertical of [false,true]){const along=vertical?height:width,cross=vertical?width:height;
 for(const slope of [0,.08,-.08,.16,-.16])for(let j=1;j<=15;j++){
  const center=cross*j/16,values=[];for(let i=0;i<along;i++){const c=center+(i-along/2)*slope;if(c>=0&&c<cross-1)values.push(vertical?sample(c,i):sample(i,c))}
  const code=scanLine(values);if(code){votes.set(code,(votes.get(code)||0)+1);if(votes.get(code)>=3)return code}
 }}return null
}
async function decodeFile(file){
 if(!file||file.size>15*1024*1024)throw Error('Choose a photo under 15 MB.');
 const url=URL.createObjectURL(file);try{const image=new Image();image.src=url;await image.decode();
 if(typeof BarcodeDetector!=='undefined'){try{const d=new BarcodeDetector({formats:['ean_13','ean_8','upc_a']});const results=await d.detect(image);const match=results.find(r=>valid(r.rawValue));if(match)return match.rawValue}catch{}}
 const scale=Math.min(1,1600/Math.max(image.naturalWidth,image.naturalHeight)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(image.naturalWidth*scale));c.height=Math.max(1,Math.round(image.naturalHeight*scale));const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,c.width,c.height);return decodePixels(ctx.getImageData(0,0,c.width,c.height));
 }finally{URL.revokeObjectURL(url)}
}
const api={valid,decodePixels,scanLine,decodeFile};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.SnapBarcode=api;
})(typeof globalThis!=='undefined'?globalThis:this);
