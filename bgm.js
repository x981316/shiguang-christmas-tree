/* 拾光圣诞 · 背景乐 v2
   改进点：
   1) 音频已改成 faststart（moov 前置）+ 96k 码率，约 2.2MB，边下边播，第一声几秒内就出来
   2) 点击后如果还在缓冲，按钮显示「加载中」波形，数据够了自动开始，不会像以前那样点了没反应
   3) 被浏览器拦下（自动播放限制）时，下一次点页面任意位置会自动接着放
   4) 记住用户开关，换页面/下次进来沿用
*/
const SRC = new URL('bgm.m4a', import.meta.url).href;
const KEY = 'xmas-bgm-on';

const audio = document.createElement('audio');
audio.src = SRC;
audio.loop = true;
audio.preload = 'metadata';
audio.setAttribute('playsinline', '');
audio.volume = 0;
audio.style.display = 'none';
document.body.appendChild(audio);

const btn = document.createElement('button');
btn.id = 'bgm-toggle';
btn.type = 'button';
btn.title = '播放圣诞背景乐';
btn.setAttribute('aria-label', '播放圣诞背景乐');
btn.innerHTML = '<span class="bgm-ico">♪</span><span class="bgm-wave"><i></i><i></i><i></i></span>';
document.body.appendChild(btn);

const style = document.createElement('style');
style.textContent = `
#bgm-toggle{
  position:fixed; right:18px; bottom:92px; z-index:2147483000;
  display:flex; align-items:center; justify-content:center; gap:2px;
  width:46px; height:46px; padding:0; cursor:pointer;
  border-radius:50%; border:1px solid rgba(214,178,96,.55);
  background:rgba(9,24,19,.62); backdrop-filter:blur(10px);
  color:#f0d9a4; font-size:18px; line-height:1;
  box-shadow:0 6px 18px rgba(0,0,0,.35);
  transition:transform .18s ease, background .25s ease, border-color .25s ease;
}
#bgm-toggle:hover{ transform:translateY(-1px); background:rgba(14,34,26,.8); border-color:rgba(224,192,120,.85); }
#bgm-toggle:active{ transform:scale(.95); }
#bgm-toggle .bgm-wave{ display:none; align-items:flex-end; gap:2px; height:14px; }
#bgm-toggle .bgm-wave i{ width:2px; background:#f0d9a4; border-radius:1px; animation:bgmWave .9s ease-in-out infinite; }
#bgm-toggle .bgm-wave i:nth-child(1){ height:6px; animation-delay:0s; }
#bgm-toggle .bgm-wave i:nth-child(2){ height:12px; animation-delay:.18s; }
#bgm-toggle .bgm-wave i:nth-child(3){ height:8px; animation-delay:.36s; }
@keyframes bgmWave{ 0%,100%{ transform:scaleY(.45); } 50%{ transform:scaleY(1); } }
#bgm-toggle.playing .bgm-ico{ display:none; }
#bgm-toggle.playing .bgm-wave{ display:flex; }
#bgm-toggle.loading{ border-color:rgba(240,217,164,.9); }
#bgm-toggle.loading .bgm-ico{ animation:bgmSpin 1.1s linear infinite; display:inline-block; }
@keyframes bgmSpin{ 0%{ transform:rotate(0deg); } 100%{ transform:rotate(360deg); } }
@media (max-width:520px){
  #bgm-toggle{ width:40px; height:40px; right:12px; bottom:128px; font-size:16px; }
}
@media (prefers-reduced-motion:reduce){
  #bgm-toggle .bgm-wave i{ animation:none; }
  #bgm-toggle.loading .bgm-ico{ animation:none; }
}
`;
document.head.appendChild(style);

let want = false;
try { want = localStorage.getItem(KEY) === '1'; } catch (e) {}

let fadeTimer = 0;
function fadeTo(target, done) {
  clearInterval(fadeTimer);
  fadeTimer = setInterval(function () {
    const d = target - audio.volume;
    if (Math.abs(d) < 0.02) {
      audio.volume = Math.max(0, Math.min(1, target));
      clearInterval(fadeTimer);
      if (done) done();
      return;
    }
    audio.volume = Math.max(0, Math.min(1, audio.volume + d * 0.18));
  }, 40);
}

function paint(on, loading) {
  btn.classList.toggle('playing', !!on);
  btn.classList.toggle('loading', !on && !!loading);
  btn.title = on ? '暂停圣诞背景乐' : (loading ? '背景乐加载中…' : '播放圣诞背景乐');
  btn.setAttribute('aria-label', btn.title);
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
}

function begin() {
  clearInterval(fadeTimer);
  audio.play().then(function () {
    fadeTo(0.5);
    paint(true, false);
  }).catch(function (err) {
    /* 多数是自动播放限制：保持待播状态，等用户下次点页面再续 */
    paint(false, false);
    want = true;
    bindKick();
  });
}

function start() {
  want = true;
  try { localStorage.setItem(KEY, '1'); } catch (e) {}
  if (audio.readyState >= 3) {
    begin();
    return;
  }
  paint(false, true);
  audio.preload = 'auto';
  try { audio.load(); } catch (e) {}
  audio.addEventListener('canplay', function onReady() {
    audio.removeEventListener('canplay', onReady);
    if (want) begin();
  });
  /* 兜底：8 秒还没拿到数据就提示继续等待，不静默失败 */
  setTimeout(function () {
    if (want && audio.readyState < 3) paint(false, true);
  }, 8000);
}

function stop() {
  want = false;
  try { localStorage.setItem(KEY, '0'); } catch (e) {}
  fadeTo(0, function () { audio.pause(); });
  paint(false, false);
}

btn.addEventListener('click', function () {
  if (!audio.paused) stop(); else start();
});

/* 上次开过音乐：等用户第一次点页面任意位置再接着放（绕开自动播放限制） */
let kicked = false;
function bindKick() {
  if (kicked) return;
  kicked = true;
  const kick = function (ev) {
    if (ev && ev.target && btn.contains(ev.target)) return;
    document.removeEventListener('pointerdown', kick, true);
    document.removeEventListener('keydown', kick, true);
    kicked = false;
    if (!want || !audio.paused) return;
    start();
  };
  document.addEventListener('pointerdown', kick, true);
  document.addEventListener('keydown', kick, true);
}

if (want) bindKick();
paint(false, false);

/* 调试用：控制台可看 __bgm.state() */
window.__bgm = {
  audio: audio,
  start: start,
  stop: stop,
  state: function () {
    return {
      paused: audio.paused,
      time: Math.round(audio.currentTime * 10) / 10,
      readyState: audio.readyState,
      networkState: audio.networkState,
      volume: Math.round(audio.volume * 100) / 100,
      want: want,
      src: SRC
    };
  }
};