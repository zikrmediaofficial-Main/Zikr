import { execFileSync } from "node:child_process";
const W=1080,H=1920;
function gray(f:string){return new Uint8Array(execFileSync("ffmpeg",["-v","error","-nostdin","-i",f,"-f","rawvideo","-pix_fmt","gray","-"],{maxBuffer:256*1024*1024}));}
const cap=gray("/tmp/clipband/plate2-scrim.png"), bare=gray("/tmp/clipband/plate2-scrim-notext.png");
const rows:string[]=[];
for(let y=0;y<H;y++){let d=0;for(let x=0;x<W;x++){if(Math.abs(cap[y*W+x]-bare[y*W+x])>25)d++;}if(d>3)rows.push(`${y}:${d}`);}
console.log("rows differing (|Δ|>25):", rows.length);
console.log(rows.slice(0,40).join(" "));
