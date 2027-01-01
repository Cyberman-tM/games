// Usage: node scripts/video/render.mjs folder output.mp4 [--voice file] [--music file] [--db=-20]
import {spawnSync} from 'node:child_process';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {parseArgs} from 'node:util';

const {positionals, values} = parseArgs({
  allowPositionals: true,
  options: {
    voice: {type: 'string'},
    music: {type: 'string'},
    db: {type: 'string', default: '-20'}
  }
});
const [folder, output] = positionals;
const db = Number(values.db);
if (positionals.length !== 2 || !output.endsWith('.mp4') || !(db >= -90 && db <= 0)) {
  throw Error('render.mjs Ordner Film.mp4 [--voice Datei] [--music Datei] [--db=-20]');
}

function run(program, args) {
  const result = spawnSync(program, args, {encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit']});
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(program + ' fehlgeschlagen');
  return result.stdout;
}

const plan = await readFile(join(folder, 'schnitt.json'), 'utf8');
const frames = JSON.parse(plan.replace(/^\uFEFF/, ''));
if (!Array.isArray(frames) || !frames.length) throw Error('Leerer Schnitt');
const lines = ['ffconcat version 1.0'];
let count = 0;
for (const {image, seconds} of frames) {
  const validImage = typeof image === 'string' && /^(intro|\d+)\.png$/.test(image);
  if (!validImage || !Number.isFinite(seconds) || seconds < 0.04) {
    throw Error('Ungültiger Eintrag: ' + image);
  }
  const length = Math.round(seconds * 25);
  lines.push('file ../' + image, 'duration ' + length / 25);
  count += length;
}
// The concat demuxer needs a following timestamp even for the final still.
lines.push('file ../' + frames.at(-1).image);
const duration = count / 25;
const args = ['-hide_banner', '-loglevel', 'error', '-n', '-f', 'concat', '-safe', '0'];
const temp = await mkdtemp(join(folder, '.render-'));

try {
  const manifest = join(temp, 'frames.txt');
  await writeFile(manifest, lines.join('\n') + '\n');
  args.push('-i', manifest);
  const filters = [];
  if (values.voice) {
    const file = resolve(values.voice);
    const length = Number(run('ffprobe', [
      '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file
    ]));
    if (!Number.isFinite(length) || length > duration + 0.04) {
      throw Error('Kommentar prüfen oder Schnitt verlängern: ' + length + ' s / ' + duration + ' s');
    }
    args.push('-i', file);
    filters.push('[1:a]loudnorm=I=-17:TP=-2:LRA=9,aresample=48000,apad[voice]');
  }
  if (values.music) {
    args.push('-i', resolve(values.music));
    const input = values.voice ? 2 : 1;
    const fade = Math.min(duration, 2);
    filters.push(
      '[' + input + ':a]loudnorm=I=-17:TP=-2:LRA=9,aresample=48000,volume=' + db + 'dB,' +
      'afade=t=out:st=' + (duration - fade) + ':d=' + fade + ',apad[music]'
    );
  }
  if (filters.length) {
    let source = values.voice ? '[voice]' : '[music]';
    if (values.voice && values.music) {
      filters.push('[voice]asplit[comment][control]');
      filters.push('[music][control]sidechaincompress=threshold=0.05:ratio=3:release=450[bed]');
      filters.push('[bed][comment]amix=inputs=2:normalize=0[mix]');
      source = '[mix]';
    }
    filters.push(source + 'alimiter=limit=0.89:level=0:latency=1[out]');
    args.push('-filter_complex', filters.join(';'), '-map', '0:v', '-map', '[out]', '-c:a', 'aac', '-b:a', '96k');
  }
  args.push(
    '-t', String(duration), '-vf', 'fps=25', '-c:v', 'libx264', '-preset', 'slow',
    '-crf', '21', '-g', '750', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', resolve(output)
  );
  run('ffmpeg', args);
  console.log(output, duration, 's');
} finally {
  await rm(temp, {recursive: true, force: true});
}
