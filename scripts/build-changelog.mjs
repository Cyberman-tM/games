import {execFileSync} from 'node:child_process';
import {readFile, writeFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';

const repository = process.env.GITHUB_REPOSITORY;
if (!repository || !/^[\w.-]+\/[\w.-]+$/.test(repository))
  throw new Error('Set GITHUB_REPOSITORY to the owner and repository name.');

const activityUrl = new URL(`/repos/${repository}/activity`, process.env.GITHUB_API_URL ?? 'https://api.github.com');
activityUrl.search = new URLSearchParams({ref: 'refs/heads/main', per_page: '100'});
const webUrl = new URL(`/${repository}/`, process.env.GITHUB_SERVER_URL ?? 'https://github.com');
const headers = {accept: 'application/vnd.github+json'};
if (process.env.GH_TOKEN) headers.authorization = `Bearer ${process.env.GH_TOKEN}`;
const pushTypes = new Set(['push', 'force_push', 'branch_creation', 'pr_merge', 'merge_queue_merge']);
const isCommitId = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value) && !/^0+$/.test(value);

function git(...args) {
  return execFileSync('git', args, {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']}).trim();
}

async function fetchActivityPage(url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, {headers, signal: AbortSignal.timeout(10000)});
      if (!response.ok) throw new Error(`GitHub activity returned HTTP ${response.status}.`);
      return response;
    } catch (error) {
      if (attempt === 2) throw error;
      await delay(1000 * (attempt + 1));
    }
  }
}

async function repositoryActivity() {
  const entries = [];
  for (let next = activityUrl; next;) {
    const response = await fetchActivityPage(next);
    entries.push(...await response.json());
    const link = response.headers.get('link')?.match(/<([^>]+)>;\s*rel="next"/i)?.[1];
    next = link ? new URL(link, next) : null;
    if (next && (next.origin !== activityUrl.origin ||
      (next.pathname !== activityUrl.pathname && !/^\/repositories\/\d+\/activity$/.test(next.pathname))))
      throw new Error('Unexpected GitHub activity pagination URL.');
  }
  return entries;
}

function summarizePush({before, after, timestamp}) {
  let compare = isCommitId(before);
  let subjects;
  try {
    subjects = git('log', '--format=%s', compare ? `${before}..${after}` : after)
      .split('\n').map(line => line.trim()).filter(Boolean);
  } catch {
    compare = false;
    subjects = [git('show', '-s', '--format=%s', after)].filter(Boolean);
  }
  return {
    timestamp: new Date(timestamp).toISOString(),
    summaries: [...new Set(subjects)].slice(0, 3),
    url: new URL(compare ? `compare/${before}...${after}` : `commit/${after}`, webUrl).href
  };
}

const head = git('rev-parse', 'HEAD');
const included = new Set(git('rev-list', head).split(/\r?\n/));
const activity = await repositoryActivity();
if (!activity.some(push => push.after === head)
  && process.env.GITHUB_EVENT_NAME === 'push'
  && process.env.GITHUB_EVENT_PATH) {
  const event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const pushedAt = event.repository?.pushed_at;
  const timestamp = typeof pushedAt === 'number' ? pushedAt * 1000 : pushedAt ?? '';
  if (event.ref === 'refs/heads/main' && event.after === head && Number.isFinite(new Date(timestamp).getTime()))
    activity.push({before: event.before, after: event.after, timestamp, ref: event.ref, activity_type: 'push'});
}
const changelog = activity
  .filter(push => push.ref === 'refs/heads/main' && pushTypes.has(push.activity_type) &&
    isCommitId(push.after) && included.has(push.after) && Number.isFinite(new Date(push.timestamp).getTime()))
  .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
  .map(summarizePush);
await writeFile(process.argv[2] ?? 'frontend/changelog.json', JSON.stringify(changelog));
console.log(`Generated ${changelog.length} changelog entries.`);
