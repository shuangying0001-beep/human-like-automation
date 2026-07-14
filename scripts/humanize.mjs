// human-like-automation —— 拟真人浏览器交互工具
// 从 caijiqi-kaifa/electron/collector/humanize.ts 抽取并通用化。
// 纯函数实现（Node ESM，零依赖）。交互类函数接受任意 Playwright 风格的 page 对象
// （鸭子类型：只要提供 mouse.move / mouse.click / mouse.wheel / keyboard.type / $ / click 即可）。

/**
 * 随机整数延时（毫秒）
 */
export function randomDelay(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/**
 * 等待随机时间
 */
export async function waitRandom(min, max) {
  const delay = randomDelay(min, max);
  await new Promise((resolve) => setTimeout(resolve, delay));
}

/**
 * 三次贝塞尔曲线单轴点
 */
export function bezierPoint(t, p0, p1, p2, p3) {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
}

/**
 * 生成从起点到终点的拟人鼠标轨迹（贝塞尔曲线 + 速度缓动 + 抖动 + 偶发停顿）
 * @returns Array<{x,y}>
 */
export function generateMousePath(startX, startY, endX, endY, steps = 20) {
  const path = [];
  const distance = Math.sqrt((endX - startX) ** 2 + (endY - startY) ** 2);
  const curveFactor = Math.min(distance * 0.3, 150);
  const curveDirection = Math.random() < 0.5 ? 1 : -1;
  const extraCurve = (Math.random() * 0.5 + 0.5) * curveDirection;

  const cp1x = startX + (endX - startX) * 0.25 + (Math.random() - 0.5) * curveFactor + extraCurve * 50;
  const cp1y = startY + (endY - startY) * 0.25 + (Math.random() - 0.5) * curveFactor + extraCurve * 30;
  const cp2x = startX + (endX - startX) * 0.75 + (Math.random() - 0.5) * curveFactor - extraCurve * 30;
  const cp2y = startY + (endY - startY) * 0.75 + (Math.random() - 0.5) * curveFactor - extraCurve * 20;

  const hasPause = Math.random() < 0.1;
  const pauseAt = Math.floor(steps * (0.4 + Math.random() * 0.3));

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    let easedT;
    if (t < 0.2) easedT = 2.5 * t * t;
    else if (t < 0.8) easedT = 0.1 + (t - 0.2) * 1.333;
    else easedT = 0.9 + ((t - 0.8) / 0.2) ** 2 * 0.1;

    const x = bezierPoint(easedT, startX, cp1x, cp2x, endX);
    const y = bezierPoint(easedT, startY, cp1y, cp2y, endY);
    const jitter = i === steps ? 0 : (Math.random() - 0.5) * 3;
    path.push({ x: x + jitter, y: y + jitter * 0.7 });
    if (hasPause && i === pauseAt) {
      path.push({ x: x + jitter, y: y + jitter * 0.7 });
      path.push({ x: x + jitter, y: y + jitter * 0.7 });
    }
  }
  return path;
}

/**
 * 拟人鼠标移动（逐点移动 + 随机速度）
 */
export async function humanMouseMove(page, targetX, targetY) {
  const startX = Math.random() * 800 + 100;
  const startY = Math.random() * 400 + 100;
  const path = generateMousePath(startX, startY, targetX, targetY, 15 + Math.floor(Math.random() * 10));
  for (const p of path) {
    await page.mouse.move(p.x, p.y);
    await new Promise((resolve) => setTimeout(resolve, randomDelay(5, 25)));
  }
}

/**
 * 拟人点击：犹豫式 hover、10% 误点修正、像素级随机偏移
 */
export async function humanClick(page, selector, options = {}) {
  const element = await page.$(selector);
  if (!element) return;
  const box = await element.boundingBox();
  if (!box) return;

  const offsetX = options.offsetX ?? (Math.random() - 0.5) * box.width * 0.6;
  const offsetY = options.offsetY ?? (Math.random() - 0.5) * box.height * 0.6;
  const targetX = box.x + box.width / 2 + offsetX;
  const targetY = box.y + box.height / 2 + offsetY;

  if (options.moveFirst !== false) {
    await humanMouseMove(page, targetX, targetY);
    const hoverProb = options.hoverProbability ?? 0.8;
    if (Math.random() < hoverProb) {
      const hoverTime = 200 + Math.random() * 500;
      await waitRandom(Math.floor(hoverTime * 0.8), Math.floor(hoverTime * 1.2));
    } else {
      await waitRandom(50, 150);
    }
  }

  const misclickProb = options.misclickProbability ?? 0.1;
  if (Math.random() < misclickProb) {
    const misclickOffsetX = (Math.random() > 0.5 ? 1 : -1) * (box.width * 0.8 + 20 + Math.random() * 30);
    const misclickOffsetY = (Math.random() > 0.5 ? 1 : -1) * (box.height * 0.3 + Math.random() * 20);
    await humanMouseMove(page, targetX + misclickOffsetX, targetY + misclickOffsetY);
    await waitRandom(100, 200);
    try { await page.mouse.click(targetX + misclickOffsetX, targetY + misclickOffsetY, { delay: randomDelay(30, 80) }); } catch (e) {}
    await waitRandom(300, 600);
    await humanMouseMove(page, targetX, targetY);
    await waitRandom(100, 200);
  }

  await page.mouse.click(targetX, targetY, { delay: options.delay ?? randomDelay(50, 150) });
}

/**
 * 拟人滚动：分多步、每步距离随机、步间随机停顿
 */
export async function humanScroll(page, options = {}) {
  const direction = options.direction ?? 'down';
  const totalDistance = options.distance ?? randomDelay(300, 800);
  const steps = options.steps ?? randomDelay(3, 8);
  const stepDistance = totalDistance / steps;
  for (let i = 0; i < steps; i++) {
    const distance = stepDistance * (0.7 + Math.random() * 0.6);
    const scrollAmount = direction === 'down' ? distance : -distance;
    await page.mouse.wheel(0, scrollAmount);
    await waitRandom(100, 400);
  }
}

/**
 * 拟人输入：逐字符 + 随机延时 + 偶发停顿
 */
export async function humanType(page, selector, text) {
  await page.click(selector);
  await waitRandom(100, 300);
  for (const char of text) {
    await page.keyboard.type(char, { delay: randomDelay(50, 200) });
    if (Math.random() < 0.1) await waitRandom(200, 500);
  }
}

/**
 * 模拟阅读行为：随机滚动/移动/停顿
 */
export async function simulateReading(page, duration = 3000) {
  const endTime = Date.now() + duration;
  while (Date.now() < endTime) {
    const action = Math.random();
    if (action < 0.5) {
      await humanScroll(page, { direction: Math.random() < 0.8 ? 'down' : 'up', distance: randomDelay(100, 300) });
    } else if (action < 0.7) {
      await humanMouseMove(page, randomDelay(200, 1200), randomDelay(200, 600));
    } else {
      await waitRandom(500, 1500);
    }
    await waitRandom(300, 800);
  }
}

/**
 * 智能拟人化调度器：按本地时段给出采集频率/间隔系数，并支持随机暂停。
 */
export class HumanizeScheduler {
  constructor(mode = 'D', timezoneOffset = 0) {
    this.mode = mode;
    this.timezoneOffset = timezoneOffset;
    this.lastPauseTime = 0;
    this.pauseUntil = 0;
  }

  _localHour() {
    const now = new Date();
    let h = now.getUTCHours() + this.timezoneOffset;
    if (h < 0) h += 24;
    if (h >= 24) h -= 24;
    return Math.floor(h);
  }

  calculate() {
    if (this.mode === 'off') {
      return { frequencyMultiplier: 1.0, intervalMultiplier: 1.0, shouldPause: false, pauseDuration: 0, reason: '拟人化已关闭' };
    }
    const h = this._localHour();
    switch (this.mode) {
      case 'A': return this._schemeA(h);
      case 'B': return this._schemeB(h);
      case 'C': return this._schemeC(h);
      case 'D': return this._schemeD(h);
      default: return this._schemeD(h);
    }
  }

  _schemeA(h) {
    let f = 1.0, reason = '';
    if (h >= 9 && h < 12) { f = 1.0; reason = '上午工作时间'; }
    else if (h >= 12 && h < 14) { f = 0.6; reason = '午休时间'; }
    else if (h >= 14 && h < 18) { f = 1.0; reason = '下午工作时间'; }
    else if (h >= 18 && h < 22) { f = 1.0; reason = '晚间活跃'; }
    else { f = 0.3; reason = '深夜低频'; }
    return { frequencyMultiplier: f, intervalMultiplier: 1 / f, shouldPause: false, pauseDuration: 0, reason: `方案A: ${reason}` };
  }

  _schemeB(h) {
    if (h >= 2 && h < 6) {
      const f = 0.2 + Math.random() * 0.1;
      return { frequencyMultiplier: f, intervalMultiplier: 1 / f, shouldPause: false, pauseDuration: 0, reason: `方案B: 凌晨低频` };
    }
    const now = Date.now();
    if (now < this.pauseUntil) {
      return { frequencyMultiplier: 0, intervalMultiplier: 999, shouldPause: true, pauseDuration: this.pauseUntil - now, reason: '方案B: 随机暂停中' };
    }
    if (now - this.lastPauseTime > randomDelay(90, 150) * 60 * 1000 && Math.random() < 0.3) {
      const d = randomDelay(3, 10) * 60 * 1000;
      this.pauseUntil = now + d; this.lastPauseTime = now;
      return { frequencyMultiplier: 0, intervalMultiplier: 999, shouldPause: true, pauseDuration: d, reason: '方案B: 触发随机暂停' };
    }
    return { frequencyMultiplier: 1.0, intervalMultiplier: 1.0, shouldPause: false, pauseDuration: 0, reason: '方案B: 正常运行' };
  }

  _schemeC(h) {
    const rad = ((h - 3) * Math.PI) / 12;
    const base = (Math.sin(rad) + 1) / 2;
    const f = 0.3 + base * 0.7;
    const r = 0.8 + Math.random() * 0.4;
    return { frequencyMultiplier: f * r, intervalMultiplier: 1 / (f * r), shouldPause: false, pauseDuration: 0, reason: `方案C: 自然波动` };
  }

  _schemeD(h) {
    let base = 1.0, reason = '';
    if (h >= 9 && h < 12) { base = 0.8; reason = '上午谨慎'; }
    else if (h >= 12 && h < 14) { base = 0.5; reason = '午休低频'; }
    else if (h >= 14 && h < 18) { base = 0.7; reason = '下午适中'; }
    else if (h >= 18 && h < 22) { base = 0.6; reason = '晚间谨慎'; }
    else if (h >= 22 || h < 2) { base = 0.4; reason = '深夜低频'; }
    else { base = 0.25; reason = '凌晨极低频'; }
    const wave = 0.85 + Math.random() * 0.3;
    const now = Date.now();
    if (now < this.pauseUntil) {
      return { frequencyMultiplier: 0, intervalMultiplier: 999, shouldPause: true, pauseDuration: this.pauseUntil - now, reason: '方案D: 智能暂停中' };
    }
    const final = base * wave;
    return { frequencyMultiplier: final, intervalMultiplier: 1 / final, shouldPause: false, pauseDuration: 0, reason: `方案D: ${reason}` };
  }

  getAdjustedDelay(baseDelay) {
    const c = this.calculate();
    return Math.round(baseDelay * c.intervalMultiplier);
  }
}

// ───────────────────────── 自测 ─────────────────────────
function _assert(name, cond) {
  if (!cond) { console.error('FAIL:', name); process.exitCode = 1; }
  else console.log('PASS:', name);
}

if (process.argv.includes('--selftest')) {
  // randomDelay 边界
  for (let i = 0; i < 200; i++) {
    const v = randomDelay(3, 8);
    if (v < 3 || v > 8) { _assert('randomDelay bounds', false); break; }
  }
  _assert('randomDelay bounds', true);

  // bezierPoint 端点
  _assert('bezier t=0 -> p0', bezierPoint(0, 1, 2, 3, 4) === 1);
  _assert('bezier t=1 -> p3', Math.abs(bezierPoint(1, 1, 2, 3, 4) - 4) < 1e-9);

  // generateMousePath 长度与首尾近似
  const path = generateMousePath(0, 0, 100, 100, 10);
  _assert('path length = steps+1', path.length === 11);
  _assert('path start ~origin', Math.abs(path[0].x - 0) < 200 && Math.abs(path[0].y - 0) < 200);
  _assert('path end ~target', Math.abs(path[path.length - 1].x - 100) < 5 && Math.abs(path[path.length - 1].y - 100) < 5);

  // scheduler off
  const s = new HumanizeScheduler('off');
  const c = s.calculate();
  _assert('scheduler off multiplier=1', c.frequencyMultiplier === 1.0 && !c.shouldPause);

  // scheduler D 返回合理区间
  const sD = new HumanizeScheduler('D', 8);
  const cD = sD.calculate();
  _assert('scheduler D in (0,1.5]', cD.frequencyMultiplier > 0 && cD.frequencyMultiplier <= 1.5);

  console.log('human-like-automation self-test done.');
}
