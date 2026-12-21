import { execFileSync } from "node:child_process";
import { measureClipTextRows, type ClipTextFrame } from "../../src/features/videos/services/clip-text-band-gate";
const W=1080,H=1920;
function load(f:string):ClipTextFrame{const g=execFileSync("ffmpeg",["-v","error","-nostdin","-i",f,"-f","rawvideo","-pix_fmt","gray","-"],{maxBuffer:256*1024*1024});return{width:W,height:H,gray:new Uint8Array(g)};}
const cap=[load("/tmp/clipband/plate1-scrim.png"),load("/tmp/clipband/plate2-scrim.png")];
const bare=[load("/tmp/clipband/plate1-scrim-notext.png"),load("/tmp/clipband/plate2-scrim-notext.png")];
const hits:any[]=[];
for (const threshold of [200,180,160,140,120,100]) {
  for (const rowDelta of [60,45,30,20]) {
    for (const minRowPixels of [8,6,4]) {
      for (const minBlockPixels of [300,200,120,60]) {
        const o={threshold,rowDelta,minRowPixels,minBlockPixels};
        const c=cap.map(f=>measureClipTextRows(f,o));
        const b=bare.map(f=>measureClipTextRows(f,o));
        if (c.every(r=>r.minRow!==null) && b.every(r=>r.minRow===null)) hits.push({threshold,rowDelta,minRowPixels,minBlockPixels,captions:c,bare:b});
      }
    }
  }
}
console.log("combos finding both captions and null on both bare scrims:", hits.length);
console.log(JSON.stringify(hits.slice(0,5),null,1));
