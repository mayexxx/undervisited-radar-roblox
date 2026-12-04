const fs = require('node:fs');
const path = require('node:path');
const input = process.env.MAKEFUN_INPUT_DIR || '/input';
const output = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const file = fs.readdirSync(input).filter(name => name.endsWith('.in')).sort()[0];
const { games } = JSON.parse(fs.readFileSync(path.join(input, file), 'utf8'));
const sum = values => values.reduce((a, b) => a + b, 0);
const mean = values => sum(values) / values.length;
const median = values => values.length ? values.sort((a, b) => a - b)[Math.floor(values.length / 2)] : 1;
const ratio = game => (1 + sum(game.daily_visits.slice(-7))) / (1 + sum(game.daily_visits.slice(0, 7)));
const drift = median(games.filter(g => g.visits >= 25000).map(ratio));
const eligible = games.filter(g => g.visits < 25000);
let ranked;

if (drift <= 1.10) {
  const platform = median(games.filter(g => g.days_since_release > 30 && sum(g.daily_visits) > 100).map(ratio));
  const limit = drift < 0.90 ? 0 : drift <= 1.02 ? 3 : 6;
  const project = game => {
    const raw = game.daily_visits;
    const daily = raw.map((value, i) => {
      const others = raw.filter((_, j) => i !== j).sort((a, b) => a - b);
      return Math.min(value, 2 * others[Math.floor(others.length / 2)]);
    });
    const recent = daily.slice(-7);
    const center = (recent.length - 1) / 2;
    const avg = mean(recent);
    const slope = recent.reduce((s, v, i) => s + (i - center) * v, 0) /
      recent.reduce((s, _, i) => s + (i - center) ** 2, 0);
    const last = Math.max(0, avg + slope * center);
    const growth = Math.max(-last / 30, Math.min(slope, last * 0.15));
    let extra = 0;
    for (let day = 1; day <= 30; day++) extra += Math.max(0, last + growth * day);
    const quality = Math.min(1.25, Math.max(0.55, 0.6 + 3 * game.favorites / Math.max(1, game.visits) + 0.02 * game.avg_session_min));
    return game.visits + extra * (platform > 1.12 ? 3.3 : 2) * quality;
  };
  ranked = eligible.map(g => ({ id: g.id, score: project(g) }))
    .filter(g => platform >= 0.92 && g.score >= 105000)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, limit).map(g => g.id);
} else {
  const scored = eligible.map(g => {
    const daily = [...g.daily_visits];
    const peak = daily.indexOf(Math.max(...daily));
    if (peak > 0 && peak < daily.length - 1) daily[peak] = (daily[peak - 1] + daily[peak + 1]) / 2;
    const first = daily.length >= 14 ? daily.slice(0, 7) : daily.slice(0, 4);
    const last = daily.slice(-7).sort((a, b) => a - b);
    const baseline = mean(first);
    const level = mean(last.length > 3 ? last.slice(1, -1) : last);
    const latest = mean(daily.slice(-3));
    const previous = mean(daily.slice(-7, -3));
    const growth = Math.log((level + 30) / (baseline + 30));
    const momentum = Math.log((latest + 30) / (previous + 30));
    const logLevel = Math.log1p((level + latest) / 2);
    const score = logLevel + 2 * Math.min(1.5, growth) + 2.5 * Math.min(0.8, momentum)
      + 20 * g.favorites / (g.visits + 500) + 0.068 * Math.min(30, g.avg_session_min)
      + 0.05 * Math.exp(-g.days_since_release / 20);
    return { id: g.id, score, growth, logLevel };
  });
  const trends = scored.filter(g => g.logLevel > 4).map(g => g.growth).sort((a, b) => a - b);
  const weak = trends.length > 20 && trends[Math.floor(trends.length / 2)] < 0.2;
  ranked = weak ? [] : scored.filter(g => g.score > 10.5)
    .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .slice(0, 10).map(g => g.id);
}
ranked = [...new Set(ranked)].slice(0, 10);
fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(path.join(output, file.slice(0, -3) + '.out'), JSON.stringify({ ranked }));
