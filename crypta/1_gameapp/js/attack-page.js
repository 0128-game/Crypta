// attack-page.js  裏面のステージ画面
import './texts.js'; // 画面の文字を、データ（crypta.json の ui-texts・names）で、置き換える
import { playWalk } from './atk3-core.js';
import { frontView } from './atk3-front.js';
import { ATK_STAGES } from './atk3-stages.js';
import { t } from './atk3-data.js';
import { markDone, doneList, isOpen, setRank } from './atk-progress.js';
import { bindFadeLinks } from './flip.js';
import { bindAdminTrigger } from './admin.js';
import { loadDialogue } from './dialogue.js';
try { await loadDialogue(); } catch (err) { console.error(err); }

const app = document.getElementById('app');
const q = new URLSearchParams(location.search);
const id = q.get('stage') ?? ATK_STAGES[0].id;
const i = ATK_STAGES.findIndex((s) => s.id === id);
const nextSt = ATK_STAGES[i + 1];
const LIST = 'attacker.html#stage-section';

if (i < 0 || !isOpen(ATK_STAGES, i, doneList())) {
  const p = document.createElement('p'); p.className = 'atk-locked'; p.append(t('page.locked'), document.createElement('br'));
  const a = document.createElement('a'); a.className = 'button button-primary'; a.href = LIST; a.textContent = t('page.lockedBack'); p.append(a);
  app.replaceChildren(p);
} else {
  const st = ATK_STAGES[i].build();
  document.title = t('page.title', { label: /\D/.test(st.label) ? st.label : t('page.stageLabel', { label: st.label }), title: st.title });
  const view = frontView; // 見せ方：表面と同じ画面で公開ゾーンを歩く
  const hooks = {
    onRecord: (r) => { markDone(id); if (r) setRank(id, r); },
    listHref: LIST,
    nextHref: nextSt ? `attack.html?stage=${nextSt.id}` : null,
  };
  playWalk(app, st, hooks, view);
}
bindAdminTrigger(document.getElementById('footer-text'));
bindFadeLinks();
