import { execFileSync } from "node:child_process";
const W=1080,H=1920;
function gray(f:string){return new Uint8Array(execFileSync("ffmpeg",["-v","error","-nostdin","-i",f,"-f","rawvideo","-pix_fmt","gray","-"],{maxBuffer:256*1024*1024}));}
const cap=gray("/tmp/clipband/plate2-scrim.png"), bare=gray("/tmp/clipband/plate2-scrim-notext.png");
const rows:string[]=[];
for(let y=1100;y<1260;y++){
  let dc=0,db=0;
  for(let x=0;x<W;x++){const a=cap[y*W+x],b=bare[y*W+x]; if(a>=160)dc++; if(b>=160)db++;}
  if(dc!==db) rows.push(`${y}:${dc}/${db}`);
}
console.log("rows where caption frame differs from bare (cap/bare >=160):", rows.length);
console.log(rows.join(" "));
