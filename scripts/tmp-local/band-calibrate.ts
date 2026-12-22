import { execFileSync } from "node:child_process";
import { measureClipTextRows, type ClipTextFrame } from "../../src/features/videos/services/clip-text-band-gate";
const W=1080,H=1920;
function load(f:string):ClipTextFrame{const g=execFileSync("ffmpeg",["-v","error","-nostdin","-i",f,"-f","rawvideo","-pix_fmt","gray","-"],{maxBuffer:256*1024*1024});return{width:W,height:H,gray:new Uint8Array(g)};}
const cap=[load("/tmp/clipband/plate1-scrim.png"),load("/tmp/clipband/plate2-scrim.png")];
const bare=[load("/tmp/clipband/plate1-scrim-notext.png"),load("/tmp/clipband/plate2-scrim-notext.png")];
const hits:any[]=[];
for (const threshold of [180,160,140]) for (const rowDelta of [60,45]) for (const minRowPixels of [6,4,3]) for (const minBlockPixels of [200,100,60]) {
  const o={threshold,rowDelta,minRowPixels,minBlockPixels};
  const c=cap.map(f=>measureClipTextRows(f,o)), b=bare.map(f=>measureClipTextRows(f,o));
  if (c.every(r=>r.minRow!==null) && b.every(r=>r.minRow===null)) hits.push({threshold,rowDelta,minRowPixels,minBlockPixels,captions:c.map(r=>[r.minRow,r.maxRow]),bare:b.map(r=>r.pixels)});
}
console.log("calibrated settings:", hits.length);
console.log(JSON.stringify(hits.slice(0,6)));
