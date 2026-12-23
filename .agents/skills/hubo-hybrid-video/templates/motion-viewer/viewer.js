(() => {
  'use strict';
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];
  const db = JSON.parse($('#db').textContent);
  const byId = new Map(db.items.map((c) => [c.id, c]));
  const esc = (value) =>
    String(value ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  const attr = esc;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const thumb = (c) => '<img loading="lazy" decoding="async" alt="" src="' + c.posterFile + '">';
  const sec = (f) => (f / db.fps).toFixed(1) + ' 秒';
  const time = (s) => Math.floor(s / 60) + ':' + (s % 60).toFixed(3).padStart(6, '0');
  const formatRange = (pair) => time(pair[0]) + ' – ' + time(pair[1]);
  const details = $('#detail');
  const button = (id, label, action = 'pick', klass = '') =>
    `<button class="${klass}" data-${action}="${attr(id)}">${esc(label)}</button>`;
  const needList = ['全部', ...new Set(db.items.map((c) => c.need))];
  const available = () => ($('#fresh').checked ? db : { ...db, recent: {} });
  const view = { need: '全部', chosen: null, plan: null, section: null, shot: null, range: null };
  // The image path is independent of both hardware and software video codecs.
  // Decode the sheet only on demand. A single clock drives a pair for frame-accurate comparisons.
  let preferFrames = false; // An explicit choice applies to this page, never to future visits.
  const activeSheets = new Set();
  function frameSequence(cards, canvases, { loop = false, report, state, failed }) {
    const count = Math.max(...cards.map((c) => c.frames));
    let offset = 0,
      started = 0,
      timer,
      ready = false,
      broken = false,
      disposed = false;
    const sheets = canvases.map((canvas, i) => {
      const image = new Image();
      image.src = cards[i].frameSheet;
      return { image, canvas, ctx: canvas.getContext('2d'), card: cards[i], last: -1 };
    });
    const player = {
      frame: 0,
      playing: false,
      pause() {
        activeSheets.delete(player);
        cancelAnimationFrame(timer);
        player.playing = false;
        state(false);
      },
      dispose() {
        player.pause();
        disposed = true;
        sheets.length = 0;
      },
      seek(f) {
        player.frame = Math.min(count - 1, Math.max(0, Math.floor(f)));
        offset = player.frame;
        started = performance.now();
        paint();
      },
      play() {
        if (broken || disposed) return;
        if (player.frame === count - 1) player.seek(0);
        player.playing = true;
        activeSheets.add(player);
        state(true, !ready);
        if (ready) begin();
      },
    };
    function paint() {
      if (!ready || disposed) return;
      for (const s of sheets) {
        const f = Math.min(player.frame, s.card.frames - 1);
        if (s.last === f) continue;
        const { width: w, height: h } = s.canvas;
        s.ctx.drawImage(
          s.image,
          (f % db.sheetColumns) * w,
          Math.floor(f / db.sheetColumns) * h,
          w,
          h,
          0,
          0,
          w,
          h,
        );
        s.last = f;
      }
      report(player.frame);
    }
    function step(now) {
      if (!player.playing || disposed) return;
      if (!canvases[0].isConnected || document.hidden) return player.pause();
      const f = offset + Math.floor((Math.max(0, now - started) * db.fps) / 1000);
      if (!loop && f >= count) {
        player.seek(count - 1);
        player.pause();
        return;
      }
      const next = f % count;
      if (next !== player.frame) {
        player.frame = next;
        paint();
      }
      timer = requestAnimationFrame(step);
    }
    function begin() {
      cancelAnimationFrame(timer);
      state(true, false);
      offset = player.frame;
      started = performance.now();
      timer = requestAnimationFrame(step);
    }
    Promise.all(sheets.map((s) => s.image.decode()))
      .then(() => {
        if (disposed) return;
        if (!canvases[0].isConnected) return player.dispose();
        for (const { image, canvas, card, ctx } of sheets) {
          if (!ctx || !image.naturalWidth || !image.naturalHeight) throw new Error('缺少帧图');
          canvas.width = image.naturalWidth / db.sheetColumns;
          canvas.height = image.naturalHeight / Math.ceil(card.frames / db.sheetColumns);
          if (canvas.width * 9 !== canvas.height * 16) throw new Error('帧图尺寸异常');
        }
        ready = true;
        paint();
        if (player.playing) begin();
      })
      .catch(() => {
        if (disposed || !canvases[0].isConnected) return;
        broken = true;
        player.pause();
        failed();
      });
    return player;
  }
  const movieURL = (card, format) => (format === 0 ? card.mp4File : card.movie);
  const formatName = ['MP4', 'WebM', '兼容播放'];
  const mediaError = (v) =>
    ({ 1: '加载中断', 2: '读取失败', 3: '解码失败', 4: '格式不受支持或文件不可读' })[v.error?.code] ||
    '播放中断';
  function stagePlayback(card, auto) {
    const demo = $('#demo'),
      toggle = $('#demoPlay'),
      canvas = $('#frameDemo');
    const fallback = $('#useFrames'),
      note = $('#playNote'),
      scrub = $('#frameSeek');
    let format,
      frames,
      generation = 0,
      wanted = false,
      lastFrame = 0,
      stall;
    const state = (playing, loading = false) => {
      wanted = playing;
      toggle.textContent = playing ? (loading ? '准备中…' : 'Ⅱ 暂停') : '▶ 播放';
      if (playing) stopHover();
    };
    function point(f) {
      lastFrame = f;
      scrub.value = String(f);
      $('#frameTime').textContent = (f / db.fps).toFixed(1) + ' / ' + sec(card.frames);
    }
    function use(next, play, at, reason = '') {
      const id = ++generation;
      format = next;
      clearTimeout(stall);
      frames?.dispose();
      frames = null;
      demo.onplay = demo.onpause = demo.onerror = demo.ontimeupdate = null;
      demo.pause();
      state(false);
      point(Math.min(card.frames - 1, Math.max(0, at)));
      demo.hidden = format === 2;
      canvas.hidden = $('#frameBar').hidden = format !== 2;
      fallback.textContent = format === 2 ? '切回视频' : '兼容播放';
      note.textContent = reason ? reason + '，已切换到 ' + formatName[format] : '';
      if (format === 2) {
        demo.removeAttribute('src');
        demo.load();
        frames = frameSequence([card], [canvas], {
          loop: true,
          report: point,
          state,
          failed: () => {
            note.textContent = '兼容帧图无法读取，请单独打开 MP4 或检查 ' + card.frameSheet;
          },
        });
        frames.seek(lastFrame);
        if (play) frames.play();
        return;
      }
      function fail(reason) {
        if (id !== generation || !demo.isConnected) return;
        const f = Math.floor((demo.currentTime || 0) * db.fps);
        use(format + 1, wanted, f || lastFrame, formatName[format] + ' ' + reason);
      }
      function watch() {
        clearTimeout(stall);
        if (!wanted) return;
        const position = demo.currentTime;
        stall = setTimeout(() => {
          if (id !== generation || !demo.isConnected || !wanted || document.hidden) return;
          if (Math.abs(demo.currentTime - position) < 0.01) fail('未响应');
          else watch();
        }, 3500);
      }
      demo.onerror = () => fail(mediaError(demo));
      demo.onplay = () => {
        if (demo.paused) return;
        state(true);
        watch();
      };
      demo.onpause = () => {
        if (!demo.paused || demo.error) return;
        clearTimeout(stall);
        state(false);
      };
      demo.ontimeupdate = () => {
        if (!demo.error && demo.readyState >= 2) lastFrame = Math.floor(demo.currentTime * db.fps);
      };
      demo.src = movieURL(card, format);
      if (lastFrame > 0) demo.currentTime = (lastFrame + 0.1) / db.fps;
      if (play) {
        state(true);
        watch();
        start(demo);
      }
    }
    toggle.onclick = () => {
      if (frames) return frames.playing ? frames.pause() : frames.play();
      if (demo.paused) {
        state(true);
        start(demo);
      } else demo.pause();
    };
    canvas.onclick = () => toggle.click();
    canvas.onkeydown = (e) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        toggle.click();
      }
    };
    scrub.oninput = () => frames?.seek(Number(scrub.value));
    fallback.onclick = () => {
      preferFrames = format !== 2;
      use(preferFrames ? 2 : 0, true, frames?.frame ?? Math.floor((demo.currentTime || 0) * db.fps));
    };
    use(preferFrames ? 2 : 0, auto, 0);
  }
  function pause(except) {
    for (const player of activeSheets) player.pause();
    $$('video').forEach((v) => {
      if (v !== except) v.pause();
    });
  }
  const start = (v) => {
    v.play().catch((error) => {
      if (!v.isConnected || !v.id || error.name === 'AbortError' || v.error) return;
      flash('播放未启动，请点击画面上的播放键重试。');
    });
  };
  let hoverTimer;
  function stopHover() {
    clearTimeout(hoverTimer);
    $$('.frame video').forEach((v) => {
      v.pause();
      v.removeAttribute('src');
      v.load();
      v.remove();
    });
  }
  let timer;
  function flash(text) {
    const toast = $('#toast');
    (details.open ? details : document.body).append(toast);
    toast.textContent = text;
    toast.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => (toast.hidden = true), 2600);
  }
  async function copy(id) {
    const node = document.getElementById(id);
    if (!node) return;
    try {
      await navigator.clipboard.writeText(node.textContent);
      flash('已复制');
    } catch {
      const range = document.createRange();
      range.selectNodeContents(node);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      try {
        if (document.execCommand('copy')) {
          flash('已复制');
          return;
        }
      } catch {}
      flash('内容已选中，请按 Ctrl+C 复制');
    }
  }
  function showDialog(title, body, wide = false) {
    pause();
    stopHover();
    $('#dialogTitle').textContent = title;
    $('#content').innerHTML = body;
    details.classList.toggle('wide', wide);
    if (!details.open) details.showModal();
    details.scrollTop = 0;
  }
  function closeDialog() {
    if (details.open) details.close();
    $('#content').replaceChildren();
  }
  details.addEventListener('close', () => {
    if (details.open) return;
    document.body.append($('#toast'));
    $('#content').replaceChildren();
  });
  $('#dismiss').onclick = closeDialog;
  function refButtons(c) {
    return c.refs.map((r, i) => button(c.id + '-' + i, '看参考片段', 'ref', 'bare')).join('');
  }
  function cardHtml(c, rank) {
    const note =
      c.status === '新实验' ? '新实验' : rank.penalty ? '近期用过' : c.id === 'Revisit' ? '片内呼应' : '';
    return `<button class="card" data-pick="${c.id}" aria-pressed="${view.chosen === c.id}">
      <span class="frame">${thumb(c)}<span class="time">${sec(c.frames)}</span>${note ? '<span class="flag">' + note + '</span>' : ''}</span>
      <strong>${esc(c.title)}</strong><small>${esc(c.need)}　·　${esc(c.layer)}</small></button>`;
  }
  function renderStage(c, play = false) {
    stopHover();
    pause();
    view.chosen = c.id;
    const q = $('#query').value.trim();
    const plan = view.plan;
    const routeRelevant = q && [plan.familiar, plan.alternate, plan.ranked[0]?.id].includes(c.id);
    const idea = routeRelevant ? plan.proposal : c.twist;
    const compare =
      [plan.familiar, plan.alternate].every((k) => byId.has(k)) && plan.familiar !== plan.alternate;
    const choices = routeRelevant ? [plan.familiar, plan.alternate].filter((k) => k && k !== c.id) : [];
    const history = c.usage;
    const sub = history.calls ? history.projects.length + ' 个项目有同名或同类用法' : '未检出历史调用';
    const usage = history.calls ? button(c.id, sub, 'usage', 'bare') : '';
    $('#stage').innerHTML = `<div class="spotlight">
      <div class="screen">
        <video id="demo" preload="metadata" muted loop controls playsinline aria-label="${attr(c.title)}动效预览" poster="${c.posterFile}"></video>
        <canvas id="frameDemo" role="button" tabindex="0" hidden aria-label="播放或暂停${attr(c.title)}的兼容预览"></canvas>
        <div id="frameBar" hidden>
          <input id="frameSeek" type="range" min="0" max="${c.frames - 1}" step="1" value="0" aria-label="兼容播放进度">
          <output id="frameTime" for="frameSeek"></output>
        </div>
      </div>
      <div class="explain">
        <div class="meta"><span>${esc(c.need)}</span><span class="tag">${esc(c.status)}</span><span>${c.frames} 帧 / ${sec(c.frames)}</span></div>
        <h2>${esc(c.title)}</h2>
        <p>${esc(c.why)}</p>
        <div class="newIdea"><strong>换个拍法 · 构思</strong>${esc(idea)}</div>
        <div class="actions"><button id="demoPlay" class="primary">▶ 播放</button>${button(c.id, '取用代码', 'code')}${button(c.id, '参数与用法', 'guide')}${refButtons(c)}</div>
        <div class="playTools"><button class="bare" id="useFrames" title="绕开视频解码，按原帧播放">兼容播放</button><a href="${c.mp4File}" target="_blank" rel="noopener">单独打开 MP4 ↗</a></div>
        <div class="playNote" id="playNote" role="status"></div>
        ${choices.length || usage ? `<div class="options">${choices.map((k) => button(k, '也看 ' + byId.get(k).title)).join('')}${compare && choices.length ? button(plan.familiar + '|' + plan.alternate, '并排比较', 'pair') : ''}${usage}</div>` : ''}
      </div></div>`;
    $$('.card').forEach((el) => el.setAttribute('aria-pressed', el.dataset.pick === c.id));
    stagePlayback(c, play);
  }
  function pick(id, scroll = true) {
    if (details.open) closeDialog();
    if (view.section !== 'gallery') {
      location.hash = 'gallery';
      view.pending = id;
      return;
    }
    if (!$('.card[data-pick="' + id + '"]')) reset();
    renderStage(byId.get(id), true);
    if (scroll && $('#stage').getBoundingClientRect().top < 0) $('#stage').scrollIntoView({ block: 'start' });
  }
  function filter(focusId) {
    const q = $('#query').value.trim(),
      layer = $('#layer').value;
    const plan = motionSearch(available(), q, { callback: $('#callback').checked });
    view.plan = plan;
    const rows = plan.ranked.filter((r) => {
      const c = byId.get(r.id);
      return (view.need === '全部' || c.need === view.need) && (!layer || layer === c.layer);
    });
    $('#needs').innerHTML = needList
      .map(
        (need) =>
          `<button aria-pressed="${need === view.need}" data-need="${attr(need)}">${esc(need)}</button>`,
      )
      .join('');
    $('#count').textContent = (q ? '匹配结果' : '可播放示例') + '  ·  ' + rows.length;
    if (rows.length) {
      const focused = typeof focusId === 'string' && rows.some((r) => r.id === focusId);
      renderStage(byId.get(focused ? focusId : rows[0].id), focused && preferFrames && !reduced);
    } else {
      view.chosen = null;
      $('#stage').innerHTML = `<div class="empty"><h2>没有合适的现成镜头</h2>
        <p>${esc(plan.ranked.length ? '试试放宽用途或层级，或者把这段交给本期独立设计。' : plan.proposal)}</p>
        <div class="options">${button('', '清空筛选', 'reset')}<a href="#references">去原片找启发</a></div></div>`;
    }
    $('#cards').innerHTML = rows.map((r) => cardHtml(byId.get(r.id), r)).join('');
    if (!reduced && matchMedia('(hover: hover)').matches) {
      $$('.card').forEach((card) => {
        card.onpointerenter = () => {
          stopHover();
          hoverTimer = setTimeout(() => {
            if (preferFrames || !card.isConnected || details.open || view.section !== 'gallery') return;
            // Hover is only a preview. Never stop a video the user started.
            const demo = $('#demo');
            if (demo && (!demo.paused || activeSheets.size) && $('#stage').getBoundingClientRect().bottom > 0)
              return;
            const vid = document.createElement('video');
            vid.playsInline = true;
            vid.muted = true;
            vid.loop = true;
            const item = byId.get(card.dataset.pick);
            vid.addEventListener(
              'error',
              () => {
                if (!vid.isConnected) return;
                vid.src = item.movie;
                start(vid);
              },
              { once: true },
            );
            vid.src = item.mp4File;
            card.querySelector('.frame').prepend(vid);
            vid.style.zIndex = '1';
            start(vid);
          }, 260);
        };
        card.onpointerleave = stopHover;
      });
    }
  }
  function reset(focusId) {
    view.need = '全部';
    $('#layer').value = '';
    $('#query').value = '';
    $('#callback').checked = false;
    $('#fresh').checked = true;
    filter(focusId);
  }
  function usageHtml(c) {
    const u = c.usage;
    return `<p>在 ${u.projects.length} 个工程的 ${u.scenes} 个场景文件中找到 ${u.calls} 处组件或函数调用。统计包含同名实现与已登记别名，不能据此认定成片使用或用户认可。</p>
      <div class="minor">${u.patterns.map(([k, n]) => esc(k) + ' × ' + n).join('　')}</div>
      ${u.examples
        .map(
          (
            s,
          ) => `<details><summary>${esc(s.project)}　${esc(s.path.split('/').at(-1))} · ${s.count} 处</summary>
        <p><code>${esc(s.path)}:${s.line}</code></p>
        <p>同一文件还用了　${esc(s.withOthers.join(' / ') || '未检出其他组件')}</p></details>`,
        )
        .join('')}`;
  }
  function guide(c) {
    const controls = c.params.join(' · ') || '示例内的子元素与样式';
    const test =
      view.plan?.ranked[0]?.id === c.id
        ? view.plan.test
        : '带声检查动作落点，静音检查主体和变化，再看读字时间。';
    showDialog(
      c.title,
      `<dl>
      <dt>适用</dt><dd>${esc(c.why)}</dd>
      <dt>不适用</dt><dd>${esc(c.avoid)}</dd>
      <dt>示例参数</dt><dd><code>${esc(controls)}</code></dd>
      <dt>时钟</dt><dd>1920 × 1080 · 30 fps · [0, ${c.frames})，使用镜头局部帧</dd>
      <dt>验收</dt><dd>${esc(test)}</dd>
      <dt>新构思</dt><dd>${esc(c.twist)}</dd></dl>
      ${c.refs.map((r) => `<p><b>${esc(r.label)}</b>　${esc(formatRange([r.start, r.end]))}<br>${esc(r.note)}</p>`).join('')}
      <div class="actions">${button(c.id, '取用代码', 'code', 'primary')}${refButtons(c)}</div>
      <h3>历史使用</h3>${usageHtml(c)}`,
    );
  }
  function code(c) {
    const install = `<div class="row"><h3>1　先装依赖文件</h3>${button('cmd', '复制安装命令', 'copy')}</div>
      <p>在横屏工作区运行，把“本期”换成目标项目名。命令只补齐缺少的文件，遇到同名改动会先停下。</p>
      <pre class="cmd" id="cmd">${esc(c.install)}</pre>`;
    const snippet = `<div class="row"><h3>2　编辑调用</h3>${button('snippet', '复制 TSX', 'copy', 'primary')}</div>
      <p>示例在 <code>src/${esc(c.example)}</code>。相对导入按该目录书写，放入其他位置时调整路径。</p>
      <pre id="snippet">${esc(c.code)}</pre>`;
    const simple = `<div class="row"><h3>3　放入时间轴</h3>${button('mount', '复制挂载代码', 'copy')}</div><p>从 <code>src/scenes/</code> 引入，在已导入 Sequence 的组件中替换起始帧。</p>
      <pre id="mount">import { ${c.id}Example } from "../gallery/${c.id}";\n\n&lt;Sequence from={0} durationInFrames={${c.frames}}&gt;\n  &lt;${c.id}Example /&gt;\n&lt;/Sequence&gt;</pre>`;
    const modules = c.modules
      .map(
        (file, i) =>
          `<details><summary>src/${esc(file)}</summary><p>${button('src' + i, '复制源码', 'copy')}</p><pre id="src${i}">${esc(db.files[file])}</pre></details>`,
      )
      .join('');
    showDialog(
      c.title + ' · Remotion',
      install +
        (c.id === 'Cues'
          ? '<p class="hint">正片先准备本期逐字表，再替换 300、384 和“细节”。演示数据只用于独立预览。</p>'
          : '') +
        `<details><summary>在独立的 Remotion 空工程试播</summary><p>把“样例工程”换成已装依赖的空工程。额外的独立入口不会改动现有主入口。</p>
          <pre id="tryout">${esc(c.install.replace('.\\本期\\remotion工程', '.\\样例工程') + c.demoFlags)}\nnode .agents/skills/hubo-hybrid-video/scripts/motion_render.mjs --project ".\\样例工程" ${c.id}</pre>
          ${button('tryout', '复制试播命令', 'copy')}</details>` +
        snippet +
        simple +
        '<h3>依赖与源码</h3><p>' +
        esc(c.assets.map((s) => 'public/' + s).join('　') || '不需要随附贴图') +
        '</p>' +
        modules,
    );
  }

  function compare(a = 'Relay', b = 'Press') {
    const cards = [byId.get(a), byId.get(b)];
    if (!cards.every(Boolean) || a === b) return;
    const pair = new Set([a, b]);
    const pixels = pair.has('Relay') && pair.has('Press');
    const directory = pair.has('Pillars') && pair.has('Relay');
    const equal = cards[0].frames === cards[1].frames;
    const last = Math.max(...cards.map((c) => c.frames)) - 1;
    const select = (i) => `<label class="choose">${i ? 'B' : 'A'}
      <select aria-label="${i ? '右' : '左'}侧示例" class="pairSelect">${db.items
        .map(
          (c) =>
            `<option value="${c.id}" ${c.id === cards[i].id ? 'selected' : ''} ${c.id === cards[1 - i].id ? 'disabled' : ''}>${esc(c.title)} · ${esc(c.id)}</option>`,
        )
        .join('')}</select></label>`;
    const title = pixels || directory ? '压缩、传输、还原' : '并排比较';
    const prompt = pixels
      ? '一种让像素自己变形，另一种把记录传给接收端。哪一版能让人说出中间传过去的内容？'
      : directory
        ? '一版交代目录，一版讲解过程。观众记住三个词后，能不能解释它们之间的关系？'
        : '比较第一眼看到什么，能否准确复述发生的变化。';
    showDialog(
      title,
      `<div class="pairMenu">
       ${button('Relay|Press', '两种原理演示', 'pair', pixels ? 'selected' : '')}
       ${button('Pillars|Relay', '目录与过程', 'pair', directory ? 'selected' : '')}
       <span class="minor">${equal ? '两段均为 ' + (last + 1) + ' 帧。' : '按原速播放，短片停在末帧。'}</span></div>
       <div class="cols">${cards
         .map(
           (c, i) => `<article>${select(i)}
         <button class="compareMovie" aria-label="${attr(c.title)}，同步播放或暂停两段"><video preload="auto" poster="${c.posterFile}" muted playsinline aria-hidden="true"></video><canvas hidden aria-hidden="true"></canvas></button>
       </article>`,
         )
         .join('')}</div>
       <div class="pairControls">
       <button class="primary" id="both">同步播放</button><button id="rewind">回到开头</button><button id="pairMode">兼容播放</button>
       <div class="scrub">
         <button id="oneBack" aria-label="后退一帧">−1</button>
         <input type="range" id="scrubber" min="0" max="${last}" step="1" value="0" aria-label="对照帧号">
         <button id="oneAhead" aria-label="前进一帧">+1</button>
         <output id="readout" for="scrubber">0 / ${last} 帧</output>
       </div></div>
       <div class="playNote" id="pairNote" role="status"></div>
       <p class="pairQuestion">${esc(prompt)}</p>
       <div class="cols pairNotes">${cards
         .map(
           (c, i) => `<article>
          <p><b>${i ? 'B' : 'A'}　</b>${esc(c.why)}</p>
          <div class="options">${button(c.id, '单独看')}${button(c.id, '取用代码', 'code')}${button(c.id, '参数与用法', 'guide')}</div>
       </article>`,
         )
         .join('')}</div>`,
      true,
    );
    const movies = $$('#content video');
    const both = $('#both');
    $$('.compareMovie').forEach((button) => (button.onclick = () => both.click()));
    const slider = $('#scrubber');
    const readout = $('#readout');
    let active = false;
    let run = 0;
    let timer;
    const report = (index) => {
      const f = Math.min(last, Math.max(0, index));
      if (Number(slider.value) !== f) slider.value = String(f);
      const label = f + ' / ' + last + ' 帧';
      if (readout.textContent !== label) readout.textContent = label;
    };
    let format = 0,
      frames,
      version = 0;
    const sheetViews = $$('#content canvas');
    const pairMode = $('#pairMode'),
      notice = $('#pairNote');
    function switchPair(next, resume, reason = '') {
      const current = ++version;
      halt();
      frames?.dispose();
      frames = null;
      format = next;
      const f = Number(slider.value);
      pairMode.textContent = format === 2 ? '切回视频' : '兼容播放';
      notice.textContent = reason ? reason + '，两段已切换到 ' + formatName[format] : '';
      movies.forEach((v, i) => {
        v.onerror = null;
        v.hidden = format === 2;
        sheetViews[i].hidden = format !== 2;
        if (format === 2) {
          v.removeAttribute('src');
          v.load();
          return;
        }
        v.onerror = () => {
          if (current === version && both.isConnected)
            switchPair(format + 1, active, formatName[format] + ' ' + mediaError(v));
        };
        v.src = movieURL(cards[i], format);
        if (f) seek(v, i, f);
      });
      if (format === 2) {
        frames = frameSequence(cards, sheetViews, {
          report,
          state: (playing, loading) => {
            active = playing;
            both.textContent = playing ? (loading ? '准备中…' : '暂停两段') : '同步播放';
          },
          failed: () => {
            notice.textContent = '兼容帧图无法读取，请点“单独看”后打开 MP4。';
          },
        });
        frames.seek(f);
      }
      if (resume) both.click();
    }
    pairMode.onclick = () => {
      preferFrames = format !== 2;
      switchPair(preferFrames ? 2 : 0, true);
    };
    function halt() {
      frames?.pause();
      active = false;
      ++run;
      cancelAnimationFrame(timer);
      movies.forEach((v) => v.pause());
      both.textContent = '同步播放';
    }
    function seek(v, i, f) {
      // A slight offset stays inside the requested frame when WebM timestamps round to milliseconds.
      const k = Math.min(cards[i].frames - 1, f);
      const target = k === 0 ? 0 : (k + 0.1) / db.fps;
      if (Math.abs(v.currentTime - target) > 0.0005) v.currentTime = target;
    }
    function jump(f) {
      halt();
      report(f);
      if (frames) return frames.seek(Number(slider.value));
      // A rapid scrub can request several decodes before either video has presented a frame.
      timer = requestAnimationFrame(() => {
        if (!both.isConnected || active) return;
        movies.forEach((v, i) => seek(v, i, Number(slider.value)));
      });
    }
    function update(play, id) {
      if (!active || id !== run || !both.isConnected) return;
      const broken = movies.find((v) => v.error);
      if (broken) return switchPair(format + 1, true, formatName[format] + ' ' + mediaError(broken));
      const t = Math.max(...movies.map((v) => v.currentTime));
      report(Math.floor(t * db.fps));
      // Test the current pair here. Old pause events can still arrive after a rapid seek and resume.
      if (play.every((v) => v.ended) || play.some((v) => v.paused && !v.ended)) halt();
      else timer = requestAnimationFrame(() => update(play, id));
    }
    $$('.pairSelect').forEach(
      (el, i) =>
        (el.onchange = () => {
          halt();
          compare(i ? a : el.value, i ? el.value : b);
        }),
    );
    $('#rewind').onclick = () => jump(0);
    $('#oneBack').onclick = () => jump(Number(slider.value) - 1);
    $('#oneAhead').onclick = () => jump(Number(slider.value) + 1);
    slider.oninput = () => jump(Number(slider.value));
    both.onclick = () => {
      if (active) {
        halt();
        return;
      }
      cancelAnimationFrame(timer);
      const f = Number(slider.value) === last ? 0 : Number(slider.value);
      report(f);
      if (frames) {
        frames.seek(f);
        frames.play();
        return;
      }
      movies.forEach((v, i) => seek(v, i, f));
      const play = movies.filter((v, i) => f < cards[i].frames);
      const id = ++run;
      active = true;
      both.textContent = '准备中…';
      const timeout = performance.now() + 8000;
      function prepare() {
        if (!active || id !== run || !both.isConnected) return;
        if (movies.some((v) => v.error) || performance.now() > timeout) {
          const broken = movies.find((v) => v.error);
          switchPair(format + 1, true, formatName[format] + ' ' + (broken ? mediaError(broken) : '未响应'));
          return;
        }
        if (movies.some((v) => v.seeking || v.readyState < 2)) {
          timer = requestAnimationFrame(prepare);
          return;
        }
        both.textContent = '暂停两段';
        Promise.all(play.map((v) => v.play()))
          .then(() => update(play, id))
          .catch(() => {
            if (!both.isConnected || id !== run) return;
            switchPair(format + 1, true, formatName[format] + ' 播放中断');
          });
      }
      timer = requestAnimationFrame(prepare);
    };
    switchPair(preferFrames ? 2 : 0, false);
  }
  const allShots = db.sources.flatMap((src) => src.cuts.map((s) => ({ ...s, src })));
  function shotSearch() {
    const filter = $('#source').value,
      state = $('#reviewed').value;
    const query = $('#shotQuery').value.trim().toLowerCase();
    const rows = allShots.filter(
      (s) =>
        (!filter || s.src.source === filter) &&
        (!state || s.src.status === state) &&
        (!query ||
          [
            s.src.label,
            s.src.name,
            s.id,
            s.speech,
            s.context,
            s.note,
            s.tone,
            '第' + s.shot + '镜',
            's' + String(s.shot).padStart(3, '0'),
          ]
            .join(' ')
            .toLowerCase()
            .includes(query)),
    );
    $('#shotCount').textContent = rows.length + ' 个镜头';
    const list = $('#shotList');
    list.innerHTML = rows
      .map(
        (s) => `<button data-shot="${attr(s.id)}">
      <img width="105" height="59" loading="lazy" alt="" src="${s.src.thumbDir}/f${String(Math.floor((s.source_frames[0] + s.source_frames[1] - 1) / 2)).padStart(7, '0')}.jpg">
      <b>${esc(s.src.label)} · ${s.shot}</b><small>${formatRange(s.source_s)}  /  ${s.src.status === 'reviewed' ? '复核' : '自动'}</small>
      <span>${esc(s.speech || s.note || s.context || s.tone || '待补内容标签')}</span></button>`,
      )
      .join('');
    list.querySelectorAll('img').forEach((img) => {
      img.onerror = () => {
        img.hidden = true;
      };
    });
    const s = rows.find((s) => s.id === view.shot) || rows[0];
    if (s) shotDetail(s);
    else {
      $('#shotDetail').innerHTML = !allShots.length
        ? '<div class="empty"><h2>用自己的参考片建索引</h2><p>在下载的工作区中，把视频放进“参考视频拆解”目录，按目录中的 README 拆解后再打开本地手册。</p><a href="https://github.com/abu942867-png/ai-video-workflow/tree/main/参考视频拆解" target="_blank" rel="noopener">查看拆解步骤 ↗</a></div>'
        : '<div class="empty"><h2>没有匹配的镜头</h2><p>可按片名或镜号查找。部分原片没有逐字稿。</p></div>';
    }
  }
  function shotDetail(s) {
    pause();
    view.shot = s.id;
    const src = s.src;
    const linked = view.range;
    const [begin, end] = linked ? [linked.start, linked.end] : s.source_s;
    const command =
      'py -3.12 .agents/skills/hubo-hybrid-video/scripts/reference_index.py "' +
      src.folder +
      '" --shot ' +
      s.shot;
    $('#shotDetail').innerHTML =
      `<video class="preview" playsinline controls preload="metadata" id="sourceMovie" src="${src.video}#t=${begin},${end}" aria-label="参考原片"></video>
      <p id="mediaNote" class="hint" hidden>原片不在本机或浏览器无法解码。可用下方原片链接或取帧命令。</p>
      <h2>${esc(src.label)} · 第 ${s.shot} 镜</h2>
      ${linked ? `<p class="hint">参考片段　${formatRange([begin, end])}<br>${esc(linked.note)}　${button(s.id, '看此镜完整范围', 'shot')}</p>` : ''}
      <div class="meta"><span>${src.status === 'reviewed' ? '人工复核表' : '自动切点，待复核'}</span><span>${formatRange(s.source_s)}</span></div>
      <p>源片 ${src.fps} fps　[${s.source_frames.join(', ')})　 /　工程 ${src.targetFps} fps　[${s.project_frames.join(', ')})</p>
      <p>${esc(s.speech || (s.context ? '来自相邻自动切点的上下文，未逐字复核。' + s.context : '本镜暂无逐字稿'))}</p>
      ${s.note ? '<p>' + esc(s.note) + '</p>' : ''}
      <div class="actions"><button class="primary" id="replay">重播片段</button>${button('shotCmd', '复制取帧命令', 'copy')}
        <a target="_blank" rel="noopener" href="${src.video}#t=${begin},${end}">打开原片 ↗</a>
        <a target="_blank" rel="noopener" href="${src.indexPath}">镜头表 ↗</a>
      </div>
      <pre id="shotCmd" class="sr">${esc(command)}</pre>
      <p class="minor">浏览器用于定位。取帧命令按所选整镜的原生时间戳导出逐帧证据，帧号从 0 开始，末帧号不含在区间内。</p>
      <div class="options">${db.items
        .filter((c) => c.refs.some((r) => r.ids.includes(s.id)))
        .map((c) => button(c.id, '关联示例 · ' + c.title))
        .join('')}</div>`;
    const v = $('#sourceMovie');
    v.addEventListener('error', () => ($('#mediaNote').hidden = false));
    const land = () => {
      if (v.readyState >= 1) v.currentTime = begin;
    };
    v.onloadedmetadata = land;
    if (v.readyState >= 1) land();
    v.onplay = () => {
      if (v.currentTime < begin - 0.06 || v.currentTime >= end - 0.015) land();
      if ('requestVideoFrameCallback' in v)
        v.requestVideoFrameCallback(function check(_, meta) {
          if (v.paused || !v.isConnected) return;
          if (meta.mediaTime >= end - 0.001) {
            v.pause();
            return;
          }
          v.requestVideoFrameCallback(check);
        });
    };
    v.ontimeupdate = () => {
      if (v.currentTime >= end && !v.paused) v.pause();
    };
    $('#replay').onclick = () => {
      land();
      start(v);
    };
    $$('#shotList button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.shot === s.id));
    const current = $('#shotList button[aria-pressed=true]');
    if (current) {
      const list = $('#shotList');
      const pos = current.getBoundingClientRect(),
        parent = list.getBoundingClientRect();
      if (pos.top < parent.top || pos.bottom > parent.bottom) list.scrollTop += pos.top - parent.top - 4;
    }
  }
  function sourceJump(code) {
    const [key, n] = code.split('-');
    const link = byId.get(key).refs[Number(n)];
    if (details.open) closeDialog();
    view.range = link;
    view.shot = link.ids[0];
    $('#source').value = link.source;
    $('#reviewed').value = '';
    $('#shotQuery').value = '';
    if (view.section === 'references') shotSearch();
    else location.hash = 'references';
  }
  function historyPage() {
    const h = db.history;
    if (!h.projects.length && !h.decisions.length) {
      $('#usage').innerHTML = '<div class="empty"><h2>还没有本地制作记录</h2><p>制作第一期后，在自己的工作区运行 motion_library.py scan 和 sync_global_docs.py，再打开本地手册查看动效的用法和出现次数。</p><a href="#gallery">先试播一个动效 →</a></div>';
      return;
    }
    const labels = {
      selected: '用户明确选用',
      rejected: '用户明确否决',
      issue: '发现问题',
      revision: '修订',
      unconfirmed: '待确认',
    };
    const list = [...db.items].filter((c) => c.usage.calls).sort((a, b) => b.usage.calls - a.usage.calls);
    $('#usage').innerHTML =
      `<p>从 ${h.projects.length} 个工程、${h.scenes} 个场景文件中识别 JSX 和直接函数调用。代码出现次数与用户评价分开统计。</p>
      <h2>近期主视觉</h2>
      <p>按场景文件最后修改日期估计最近三个项目，剔除小样和 Demo。时间不等于发布日期。相同主视觉在检索中后移，基础运镜和主动回访不受影响。</p>
      <div class="options">${Object.entries(db.recent)
        .map(([k, n]) => `<span>${esc(k)}　/　${esc(n.join('、'))}</span>`)
        .join('')}</div>
      <h2>能回查的反馈</h2>
      ${h.decisions
        .map(
          (
            d,
          ) => `<div class="decision"><div><span class="minor">${esc(d.project)} · ${esc(d.date)} · ${esc(d.at)}</span>
      <h3>${esc(d.motif)}　/　${esc(labels[d.verdict])}</h3>
      <p>${esc(d.issue)}</p><p class="minor">${esc(d.source)}　·　${esc(d.revision)}</p></div>
      <div><p>${esc(d.change)}</p><p class="minor">${esc(d.scope)}</p></div></div>`,
        )
        .join('')}
      <h2>场景里的用法</h2><p class="minor">仅检索 ${esc(h.scope)}。同名实现不一定相同，外部模块内部调用和运行时动态属性无法据此确认。</p>
      <div class="tablewrap"><table><thead><tr><th>动效</th><th>工程</th><th>场景文件</th><th>调用</th><th>常见写法</th><th>明细</th></tr></thead><tbody>
      ${list.map((c) => `<tr><td>${esc(c.title)}</td><td>${c.usage.projects.length}</td><td>${c.usage.scenes}</td><td>${c.usage.calls}</td><td><code>${esc(c.usage.patterns[0][0])}</code></td><td>${button(c.id, '位置与组合', 'usage')}</td></tr>`).join('')}
      </tbody></table></div>`;
  }

  function route() {
    const [action, left, right] = location.hash.slice(1).split('/');
    const section = ['gallery', 'references', 'history'].includes(action) ? action : 'gallery';
    if (details.open) closeDialog();
    pause();
    stopHover();
    view.section = section;
    $$('main>section').forEach((el) => (el.hidden = el.id !== section));
    $$('nav a').forEach((a) => {
      if (a.dataset.tab === section) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    if (section === 'references') shotSearch();
    if (section === 'history') historyPage();
    if (section === 'gallery') {
      if ((action === 'item' || action === 'frames') && byId.has(left)) {
        preferFrames = action === 'frames';
        reset(left);
      } else filter();
      if (view.pending) {
        const id = view.pending;
        view.pending = null;
        pick(id, false);
      }
    }
    scrollTo(0, 0);
    if (action === 'compare') {
      if (!left && !right) compare();
      else if (byId.has(left) && byId.has(right) && left !== right) compare(left, right);
      else flash('这组示例不存在，可以重新选择。');
    }
  }
  $('#source').innerHTML =
    '<option value="">全部参考片</option>' +
    db.sources.map((s) => `<option value="${s.source}">${esc(s.label)}　·　${s.shots} 镜</option>`).join('');
  $('#footer').textContent =
    '动效手册　 /　' +
    db.items.length +
    ' 个示例　·　' +
    db.sources.length +
    ' 条参考片　·　' +
    allShots.length +
    ' 个镜头　 /　静音预览 · 30 fps';
  $('#compare').onclick = () => compare();
  $('#reset').onclick = reset;
  $('#query').oninput = filter;
  for (const el of [$('#callback'), $('#fresh'), $('#layer')]) el.onchange = filter;
  for (const el of [$('#source'), $('#reviewed'), $('#shotQuery')])
    el.oninput = () => {
      view.range = null;
      view.shot = null;
      shotSearch();
    };
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const d = btn.dataset;
    if (d.pick) pick(d.pick);
    if (d.need) {
      view.need = d.need;
      filter();
    }
    if (d.guide) guide(byId.get(d.guide));
    if (d.code) code(byId.get(d.code));
    if (d.copy) copy(d.copy);
    if (d.usage) showDialog(byId.get(d.usage).title + ' · 使用记录', usageHtml(byId.get(d.usage)));
    if (d.ref) sourceJump(d.ref);
    if (d.pair) compare(...d.pair.split('|'));
    if ('reset' in d) reset();
    if (d.shot) {
      view.range = null;
      shotDetail(allShots.find((s) => s.id === d.shot));
    }
  });
  document.addEventListener('keydown', (e) => {
    if (
      e.key === '/' &&
      !e.ctrlKey &&
      !e.metaKey &&
      !details.open &&
      !e.target.closest('input,textarea,select')
    ) {
      e.preventDefault();
      if (view.section === 'history') {
        location.hash = 'gallery';
        return;
      }
      (view.section === 'references' ? $('#shotQuery') : $('#query')).focus();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
  });
  window.addEventListener('hashchange', route);
  route();
})();
