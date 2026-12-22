import { execFileSync } from "node:child_process";
const W=1080,H=1920;
function gray(f:string){return new Uint8Array(execFileSync("ffmpeg",["-v","error","-nostdin","-i",f,"-f","rawvideo","-pix_fmt","gray","-"],{maxBuffer:256*1024*1024}));}
function lin(c:number){const s=c/255;return s<=0.03928?s/12.92:Math.pow((s+0.055)/1.055,2.4);}
function ratio(a:number,b:number){const la=lin(a),lb=lin(b);const hi=Math.max(la,lb),lo=Math.min(la,lb);return (hi+0.05)/(lo+0.05);}
function measure(cap:Uint8Array, bare:Uint8Array, top:number, bottom:number){
  const bg:number[]=[],ink:number[]=[];
  for(let y=top;y<bottom;y++) for(let x=0;x<W;x++){bg.push(bare[y*W+x]); ink.push(cap[y*W+x]);}
  bg.sort((a,b)=>a-b); ink.sort((a,b)=>a-b);
  const bgMed=bg[Math.floor(bg.length/2)];
  const inkHigh=ink[Math.floor(ink.length*0.995)];
  return {bgMed, inkHigh, ratio: Number(ratio(inkHigh,bgMed).toFixed(2))};
}
for (const plate of ["plate1","plate2"]) {
  const cap=gray(`/tmp/clipband/${plate}-scrim.png`), bare=gray(`/tmp/clipband/${plate}-scrim-notext.png`);
  const dhikr=measure(cap,bare,1120,1205);
  const ref=measure(cap,bare,1218,1240);
  console.log(plate, "dhikr", JSON.stringify(dhikr), "reference", JSON.stringify(ref));
}
