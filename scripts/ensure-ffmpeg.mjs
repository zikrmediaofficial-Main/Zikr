import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { gunzip } from 'node:zlib';
import { promisify } from 'node:util';
import { dirname, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import https from 'node:https';

const gunzipAsync = promisify(gunzip);
// Both binaries come from the same pinned release and the same mechanism, because the deploy
// needs both and apt is not a mechanism: on 2027-01-01 the deploy job spent its five minutes in
// `apt-get update` and never installed anything, so six merged pull requests sat on main while
// production served a commit from hours earlier. A pinned file with a checksum is a dependency;
// an apt mirror at deploy time is a coin flip.
const BINARIES = [
  {
    name: 'ffmpeg',
    outputPath: resolve(process.cwd(), 'vendor/ffmpeg'),
    archivePath: resolve(process.cwd(), 'vendor/ffmpeg-linux-x64.gz'),
    url: 'https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/ffmpeg-linux-x64.gz',
    expectedSha256: 'bfe8a8fc511530457b528c48d77b5737527b504a3797a9bc4866aeca69c2dffa',
  },
  {
    // The recitation gate measures a file's duration with ffprobe, and the pinned ffmpeg bundle
    // never carried it: the deploy job installed the distro package instead, which is the step
    // that failed. Same release, same checksum, no network beyond the one this script already does.
    name: 'ffprobe',
    outputPath: resolve(process.cwd(), 'vendor/ffprobe'),
    archivePath: resolve(process.cwd(), 'vendor/ffprobe-linux-x64.gz'),
    url: 'https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/ffprobe-linux-x64.gz',
    expectedSha256: '25d9b6ccb05e3d9de9e04e31e2506d8dd7f9f0418981965ac6df12e8d3afd067',
  },
];

async function download(urlString, target) {
  await new Promise((resolvePromise, reject) => {
    const request = https.get(urlString, { headers: { 'User-Agent': 'ZIKR-build/1.0' } }, response => {
      if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
        response.resume();
        resolvePromise(download(response.headers.location, target));
        return;
      }
      if (response.statusCode !== 200) {
        response.resume();
        reject(new Error(`ffmpeg download failed with HTTP ${response.statusCode}`));
        return;
      }
      const output = createWriteStream(target, { mode: 0o755 });
      pipeline(response, output).then(resolvePromise, reject);
    });
    request.on('error', reject);
    request.setTimeout(120000, () => request.destroy(new Error('ffmpeg download timed out')));
  });
}

async function main() {
  // Vercel is deliberately not a renderer anymore. Avoid downloading a large
  // native binary during web builds; GitHub Actions installs FFmpeg directly.
  if (process.env.VERCEL === '1' || process.env.VERCEL_ENV) {
    console.log('[ensure-ffmpeg] Skipping FFmpeg bundle on Vercel; GitHub Actions is the canonical renderer.');
    return;
  }

  if (process.platform !== 'linux' || process.arch !== 'x64') {
    console.log(`[ensure-ffmpeg] Skipping bundled Linux binary on ${process.platform}/${process.arch}.`);
    return;
  }

  for (const binary of BINARIES) {
    await mkdir(dirname(binary.outputPath), { recursive: true });

    try {
      const existing = await readFile(binary.outputPath);
      if (existing.length > 1024) {
        console.log(`[ensure-ffmpeg] Existing bundled ${binary.name} found.`);
        continue;
      }
    } catch {
      // Missing file; download below.
    }

    console.log(`[ensure-ffmpeg] Downloading pinned static ${binary.name} build...`);
    await download(binary.url, binary.archivePath);
    const archive = await readFile(binary.archivePath);
    const actualSha256 = createHash('sha256').update(archive).digest('hex');
    if (actualSha256 !== binary.expectedSha256) {
      throw new Error(`${binary.name} archive checksum mismatch: expected ${binary.expectedSha256}, got ${actualSha256}`);
    }

    const binaryBytes = await gunzipAsync(archive);
    if (binaryBytes.length < 1024 * 1024) {
      throw new Error(`${binary.name} binary is unexpectedly small: ${binaryBytes.length} bytes`);
    }
    await writeFile(binary.outputPath, binaryBytes, { mode: 0o755 });
    console.log(`[ensure-ffmpeg] Bundled ${binary.name} at ${binary.outputPath} (${binaryBytes.length} bytes).`);
  }
}

main().catch(error => {
  console.error('[ensure-ffmpeg] Fatal:', error);
  process.exit(1);
});
