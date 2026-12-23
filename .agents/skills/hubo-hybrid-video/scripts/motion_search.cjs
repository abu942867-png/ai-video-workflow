/* Shared by the offline page and CLI. Keep proposals visibly distinct from rendered examples. */
function motionSearch(db, query, options = {}) {
  const norm = (x) =>
    String(x)
      .normalize('NFKC')
      .toLowerCase()
      .replace(/([1234])(?=个|步|项|点|种|段|张|次)/gu, (_, i) => '零一二三四'[i])
      .replace(/[\s，。、？！：；,.!?→﹣+·/\\-]/gu, '');
  const q = norm(query);
  const byId = new Map(db.items.map((item) => [item.id, item]));
  const recent = new Set([
    ...Object.keys(db.recent),
    ...(options.recent || []).map((key) => byId.get(key)?.motif || key),
  ]);
  const matches = db.routes
    .map((route) => {
      const terms = route.terms.filter((t) => q.includes(norm(t)));
      const weight = terms.length
        ? Math.max(...terms.map((t) => norm(t).length)) + (terms.length - 1) * 1.65
        : 0;
      // A subject such as a price jump outranks a generic request for an opening.
      const generic = route.classic === 'Whip' && route.terms.includes('片头');
      const softReturn = route.classic === 'Revisit' && terms.every((t) => !t.startsWith('第'));
      return { route, weight: generic || softReturn ? weight * 0.35 : weight };
    })
    .filter((m) => m.weight > 0)
    .sort((a, b) => b.weight - a.weight);
  const explicitReturn = matches.some(
    (m) =>
      m.route.classic === 'Revisit' &&
      m.route.terms.some((t) => ['回访', '回到', '呼应', '再提', '接着讲'].includes(t) && q.includes(t)),
  );
  const callback = !!options.callback || explicitReturn || matches[0]?.route.classic === 'Revisit';
  const pixelRun =
    /像素|图像|颜色|同色|色块/.test(q) &&
    /(?:缩成|压缩|连续|传输|传过去|归并|解码|还原|复原|组数|计数)/.test(q);
  const preferred = (pixelRun && db.routes.find((r) => r.experiment === 'Press')) || matches[0]?.route;
  const route =
    callback && ['Revisit', 'Pillars', 'Relay'].includes(preferred?.classic)
      ? db.routes.find((r) => r.classic === 'Revisit')
      : preferred;
  const ranked = [];
  const vague = new Set([
    '另一个',
    '变化',
    '两个',
    '一起',
    '突然',
    '观众',
    '注意',
    '关键',
    '视频',
    '时间',
    '过程',
    '资料',
    '动画',
    '连续',
    '前后',
  ]);
  for (const item of db.items) {
    const terms = [item.title, item.need, item.motif, ...item.tags, ...item.components, item.id].map(norm);
    const direct = q && [item.id, ...item.components, item.title].some((s) => norm(s) === q);
    const keywords = q
      ? [...new Set(terms)].filter((t) => t.length >= 2 && q.includes(t) && !vague.has(t))
      : [];
    const partial =
      q && (terms.some((t) => t.includes(q)) || item.usage.projects.some((name) => norm(name).includes(q)));
    let score = direct ? 120 : 0;
    score += Math.min(
      20,
      keywords.reduce((v, t) => v + Math.min(6, t.length), 0),
    );
    if (partial) score += 5;
    const index = route?.first.indexOf(item.id) ?? -1;
    if (index !== -1) score += 48 - index * 8;
    if (route?.experiment === 'Press' && index === -1 && !direct) continue;
    if (q && !score && !(callback && item.id === 'Revisit' && !route)) continue;
    if (!q) score = 0;
    const repeated = item.layer === '组合镜头' && recent.has(item.motif);
    // Prefer an interchangeable option only when it serves the same purpose.
    const interchangeable = index === 0 && route?.substitutes?.includes(route.first[1]);
    const penalty = repeated && !callback && !direct ? (interchangeable ? 18 : index === 0 ? 5 : 12) : 0;
    if (callback && item.id === 'Revisit' && (!route || ['Revisit', 'Pillars'].includes(route.classic)))
      score += 40;
    if (q && !callback && item.id === 'Revisit' && !direct) score -= 25;
    if (q && score <= 0) continue;
    ranked.push({
      id: item.id,
      score: score - penalty,
      repeated,
      penalty,
      matched: [...new Set(keywords)].slice(0, 4),
    });
  }
  ranked.sort((a, b) => b.score - a.score);
  const winner = byId.get(ranked[0]?.id);
  const familiar = route?.classic || (winner?.status !== '新实验' && winner?.id) || null;
  const alternate = route?.experiment || (winner?.status === '新实验' && winner?.id) || null;
  return {
    ranked,
    callback,
    familiar,
    alternate,
    proposal:
      route?.invent ||
      winner?.twist ||
      '没有明确匹配。提取本期对象和变化，用物体本身的运动、遮挡或因果关系设计一次新试验。',
    test: route?.test || '缩小静音看一遍，能否说出主角、变化和原因？再开声核对重音。',
    recent: [...recent],
  };
}
if (typeof module !== 'undefined' && typeof require === 'function' && require.main === module) {
  const { db, query, options } = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
  process.stdout.write(JSON.stringify(motionSearch(db, query, options)));
}
