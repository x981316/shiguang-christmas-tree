/* 圣诞树背景乐：默认不自动播放，点一下开始；记住用户的选择
   音频同目录 bgm.m4a，preload=none，只有点开才下载，不影响首屏 */

const SRC = new URL('bgm.m4a', import.meta.url).href;
const KEY = 'xmas-bgm-on';

const audio = document.createElement('audio');
audio.src = SRC;
audio.loop = true;
audio.preload = 'none';
audio.volume = 0;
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
  position:fixed; right:18px; bottom:92px; z-index:60;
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
@media (max-width:520px){
  #bgm-toggle{ width:40px; height:40px; right:12px; bottom:80px; font-size:16px; }
}
@media (prefers-reduced-motion:reduce){
  #bgm-toggle .bgm-wave i{ animation:none; }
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

function paint(on) {
  btn.classList.toggle('playing', on);
  btn.title = on ? '暂停圣诞背景乐' : '播放圣诞背景乐';
  btn.setAttribute('aria-label', btn.title);
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
}

function start() {
  want = true;
  try { localStorage.setItem(KEY, '1'); } catch (e) {}
  audio.play().then(function () {
    fadeTo(0.5);
    paint(true);
  }).catch(function () {
    paint(false);
  });
}

function stop() {
  want = false;
  try { localStorage.setItem(KEY, '0'); } catch (e) {}
  fadeTo(0, function () { audio.pause(); });
  paint(false);
}

btn.addEventListener('click', function () {
  if (audio.paused) start(); else stop();
});

/* 上一次开过音乐：等用户第一次点页面任意位置再接着放（绕开浏览器自动播放限制） */
if (want) {
  const kick = function (ev) {
    /* 点的是音乐按钮本身：交给按钮自己的 click 处理，避免开始后又被暂停 */
    if (ev && ev.target && btn.contains(ev.target)) return;
    document.removeEventListener('pointerdown', kick, true);
    document.removeEventListener('keydown', kick, true);
    if (!audio.paused) return;
    audio.play().then(function () { fadeTo(0.5); paint(true); }).catch(function () {});
  };
  document.addEventListener('pointerdown', kick, true);
  document.addEventListener('keydown', kick, true);
}

paint(false);