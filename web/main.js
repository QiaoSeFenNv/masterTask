import {requireGame} from './game.bundle.js';
import {createPreviewAPI} from './preview-api.js';
import {installWechatBridge} from './wx-bridge.js';
import {installPack3DHost} from './pack3d-host.js';
import previewCatalog from './catalog.js';

const canvas = document.querySelector('#game');
const surface = document.querySelector('#screen');
const status = document.querySelector('#status');
const dialog = document.querySelector('#note-dialog');
const note = document.querySelector('#note-input');
const form = document.querySelector('#note-form');
let modalRequest = null;
function closeModal(confirm) {
  const request = modalRequest;
  modalRequest = null;
  dialog.close();
  if (request && typeof request.success === 'function') request.success({confirm, cancel: !confirm, content: note.value});
}
function openModal(options) {
  modalRequest = options;
  document.querySelector('#note-title').textContent = options.title || '记录想法';
  note.value = options.content || '';
  note.placeholder = options.placeholderText || '';
  note.maxLength = options.title === '搜索图鉴' ? 40 : 200;
  note.rows = options.title === '搜索图鉴' ? 1 : 5;
  const label = form.querySelector?.('label');
  if (label) label.textContent = options.title === '搜索图鉴' ? '按卡名或图鉴编号查找' : '记一句今天最想记住的话';
  const submit = form.querySelector?.('button[type=submit]');
  if (submit) submit.textContent = options.title === '搜索图鉴' ? '搜索' : '保存';
  dialog.showModal();
  requestAnimationFrame(() => note.focus());
}
form.addEventListener('submit', event => { event.preventDefault(); closeModal(true); });
document.querySelector('#note-cancel').addEventListener('click', () => closeModal(false));
dialog.addEventListener('cancel', event => { event.preventDefault(); closeModal(false); });

// 构建单独输出完整且带内容版本的目录；预览 API 与游戏模块共享同一个运行数组。
// 旧两卡 bundle 数据不会成为本轮预览的抽卡或图鉴来源。
if (previewCatalog.roles.length !== 18 || new Set(previewCatalog.roles.map(role => role.id)).size !== 18)
  throw new Error('预览目录不完整，请重新构建 v179。');
const gameCatalog = requireGame('data/roles.js');
gameCatalog.version = previewCatalog.version;
gameCatalog.roles = previewCatalog.roles;
const catalogRoles = gameCatalog.roles;
// The test URL is a separate, entirely transient preview using production Canvas rendering.
const athenaTest = typeof location !== 'undefined' && new URL(location.href).searchParams.get('test') === 'athena3d';
const api = createPreviewAPI(catalogRoles, athenaTest ? {storage: null} : {});
installWechatBridge({canvas, surface, api, modal: openModal, persistStorage: !athenaTest});
const app = requireGame('js/app.js');
const env = requireGame('js/env.js');
const config = requireGame('js/config.js');
const buildTag = (config && config.BUILD_TAG) || 'v179';
if (previewCatalog.buildTag && previewCatalog.buildTag !== buildTag)
  throw new Error('构建版本不一致，请刷新页面。');
const buildTagEl = document.querySelector('#build-tag');
if (buildTagEl) {
  buildTagEl.textContent = buildTag + ' · ' + catalogRoles.length + '卡';
  buildTagEl.title = previewCatalog.buildExplanation || '请重新构建以查看版本说明。';
}
const buildInfoEl = document.querySelector('#build-info');
if (buildInfoEl) buildInfoEl.textContent = buildTagEl ? buildTagEl.title : previewCatalog.buildExplanation;
config.COVER_BASE_URL = './cards/';
config.ROLE_BASE_URL = './cards/';
const game = app.start();
// Also exposes the production modules for repeatable browser integration checks.
const pack3d = installPack3DHost({game, requireGame, surface});
globalThis.rolesPreview = {game, requireGame, buildTag, buildVer: previewCatalog.buildVer,
  contentSha256: previewCatalog.contentSha256, sourceRevision: previewCatalog.sourceRevision, sourceSnapshot: previewCatalog.sourceSnapshot, pack3d};
if (athenaTest) {
  document.querySelector('.series-tag').textContent = '测试 · 不保存';
  const link = document.querySelector('#athena-test');
  link.href = './'; link.textContent = '返回普通预览';
  let opened = false;
  const openAthenaTest = () => {
    if (opened || game.store.state.status !== 'ready') return;
    opened = true;
    const role = {...catalogRoles.find(role => role.id === 'athena'), owned: true, times: 1,
      tier: 3, level: 3, maxTier: 3, displayTier: 3};
    Object.assign(game.store.state, {tab: 'collection', scroll: 0,
      collection: {loading: false, cards: [role]}, collectionFilter: 'all', collectionQuery: '',
      fusion: {version: 1, roles: {athena: {plain: 0, holo: 0, effect: 1, seenTimes: 0, displayTier: 3}}}});
    game.store.selectCard(role);
    game.render();
    requireGame('js/render.js').cardViewer.open(game.store.state);
    game.render();
  };
  game.store.subscribe(openAthenaTest);
  openAthenaTest();
}
function updateHint() {
  const state = game.store.state;
  const frame = surface.parentElement;
  const stage = typeof game.store.stage === 'function' ? game.store.stage() : ((state.anim && state.anim.kind) || '');
  if (frame && frame.classList) frame.classList.toggle('workspace-wide', Boolean(state.selected || state.sharePreview ||
    state.tab === 'collection' || state.tab === 'fusion' || (state.tab === 'today' && (stage === 'summary' || (state.draw && !stage)))));
  const rem = state.quota ? state.quota.remaining : 0;
  const canVideo = role => { try { return requireGame('js/role-video.js').canPlay(role); } catch (_) { return false; } };
  const sheetVideo = state.selected && canVideo(state.selected);
  const todayVideo = state.draw && canVideo(state.draw.role);
  const todayCard = requireGame('js/today-card.js');
  const uniqueToday = typeof todayCard.dedupeDrawsToday === 'function'
    ? todayCard.dedupeDrawsToday(state.drawsToday)
    : (Array.isArray(state.drawsToday) ? state.drawsToday : []);
  const multiToday = uniqueToday.length > 1;
  const renderView = requireGame('js/render.js');
  const layoutMod = requireGame('js/layout.js');
  const viewerOpen = Boolean(renderView.cardViewer && renderView.cardViewer.isOpen());
  const viewerCount = viewerOpen ? (renderView.cardViewer.snapshot().count || 1) : 0;
  const colCards = (state.collection && state.collection.cards) || [];
  const colScrollable = Boolean(
    state.scrollMax > 0 ||
    (colCards.length > 0 && typeof layoutMod.isCollectionScrollable === 'function' && layoutMod.isCollectionScrollable(colCards.length, env.viewport()))
  );
  if (typeof renderView.stageHintText === 'function') {
    status.textContent = renderView.stageHintText(state, {
      stage,
      viewerOpen,
      viewerCount,
      colScrollable,
      sheetVideo,
      todayVideo,
      multiToday,
    });
  } else {
    const holTag = typeof layoutMod.holidayBonusLabel === 'function'
      ? layoutMod.holidayBonusLabel(state.date || (state.draw && state.draw.date), state.quota, state.drawsToday)
      : '';
    const remSuffix = rem > 0 ? ('（还可翻 ' + rem + ' 次' + (holTag ? ' · ' + holTag : '') + '）') : (holTag ? ('（' + holTag + '）') : '');
    const hints = {pack: '点一下拆包' + remSuffix, opening: '卡包就位，准备撕开',
      tear: '划一下，把包撕开', tearFinish: '开了，卡牌正在出来', ring: '左右拨动，点一张翻开' + remSuffix,
      top: '就这张了', reveal: rem > 0 ? '点继续抽再翻一张，或看今日' : '点一下，开始今天'};
    const isDesktop = typeof env.inputMode === 'function' && env.inputMode() === 'desktop';
    const scrollVerb = isDesktop ? '滚轮' : '往下划';
    const collectionListHint = typeof renderView.collectionHintText === 'function'
      ? renderView.collectionHintText(colScrollable, isDesktop)
      : (colScrollable ? (scrollVerb + '浏览图鉴 · 点开看详情') : '点开卡片看详情');
    const sheetHint = viewerOpen
      ? ((viewerCount > 1 ? '左右滑切卡 · ' : '') + '按住看反光 · 点一下翻面')
      : (state.selected && state.selected.id
        ? (state.selected.owned === false
          ? '未拥有 · 抽到后解锁立绘、全文与寄语'
          : (state.sheetScrollMax > 0
            ? ('按住看反光 · 点一下看大图 · ' + scrollVerb + '可以合成')
            : '按住看反光 · 点一下看大图') + (sheetVideo ? ' · 长按3秒看角色动起来' : ''))
        : collectionListHint);
    const todayScroll = state.scrollMax > 0 ? (' · ' + scrollVerb + '看今日任务') : '';
    const todayHint = (multiToday ? '左右滑切卡 · ' : '') + '按住看反光 · 点一下翻面' + todayScroll + (todayVideo ? ' · 长按3秒看角色动起来' : '');
    status.textContent = state.confirmModal
      ? '请确认是否清空当前记录（点确认清空，或点取消返回）'
      : (state.adMock
        ? '预览模拟播放中（倒计时结束后发放 +1，点取消不发放）'
        : (state.sharePreview
          ? '分享预览：保存或分享今日卡图'
          : (state.fusionCelebration
            ? '合成成功！点收下新卡返回图鉴详情'
            : (state.status !== 'ready' ? '等一下，翻翻今天的包…' :
            (state.tab === 'collection'
              ? sheetHint
              : (stage ? hints[stage] : '') || todayHint)))));
  }
  const endSentence = text => {
    const s = String(text || '').trim().replace(/。+$/, '。');
    if (!s) return '';
    return /[。！？!?…]$/.test(s) ? s : s + '。';
  };
  canvas.setAttribute('aria-label', state.draw && state.tab === 'today' && !stage
    ? '今日角色卡牌：' + endSentence(state.draw.role.name) + endSentence(state.draw.role.intro) + '移动鼠标或按住晃动看全息反光，点击或按空格翻面' + (todayVideo ? '，长按3秒播放角色小传视频。' : '。')
    : (state.draw && state.tab === 'today' && stage === 'reveal'
      ? '今日角色揭晓：' + endSentence(state.draw.role.name) + (rem > 0 ? '点继续抽或看今日。' : '点开始今天进入今日页。')
      : '每日角色互动卡包，按屏幕提示选择和拖动'));
}
window.addEventListener('keydown', event => {
  const target = event.target || {};
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || modalRequest ||
      target.isContentEditable || /^(INPUT|TEXTAREA|SELECT|SUMMARY)$/.test(target.tagName || '')) return;
  const state = game.store.state;
  if (event.key === 'Escape') {
    if (game.store.state.confirmModal) {
      event.preventDefault();
      game.store.closeConfirm();
      return;
    }
    if (game.store.state.adMock) {
      event.preventDefault();
      if (typeof game.store.cancelAdMock === 'function') game.store.cancelAdMock();
      return;
    }
    if (game.store.state.fusionCelebration) {
      event.preventDefault();
      game.store.closeFusionCelebration();
      return;
    }
    const roleVideo = requireGame('js/role-video.js');
    if (roleVideo.isActive()) {
      event.preventDefault();
      roleVideo.close();
      return;
    }
  }
  if (state.confirmModal || state.adMock || state.adBusy || state.fusionCelebration || state.sharePreview ||
      requireGame('js/role-video.js').isActive()) return;
  // 按当前页面分发，只监听一次；无需先点击某个 Canvas 获取焦点。
  if (typeof pack3d.handleKeydown === 'function' && pack3d.handleKeydown(event)) return;
  if ((event.key === 'Enter' || event.key === ' ') && /^(BUTTON|A)$/.test(target.tagName || '')) return;
  if (state.tab === 'today' && game.store.stage() === 'packPick') {
    const c = state.packCarousel;
    if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && c && !c.dragging && game.store.canOpenPack()) {
      event.preventDefault();
      const flow = requireGame('js/pack-flow.js');
      const slot = Math.round(c.snap ? c.snap.to : c.position) + (event.key === 'ArrowRight' ? 1 : -1);
      game.store.centerPack(flow.packIndex(slot), slot);
    } else if (event.key === 'Escape') {
      event.preventDefault(); game.store.backToPackPick();
    } else if ((event.key === 'Enter' || event.key === ' ') && c) {
      event.preventDefault(); game.store.choosePack(c.index);
    }
    return;
  }
  const renderView=requireGame('js/render.js');
  const viewerOpen=Boolean(renderView.cardViewer && renderView.cardViewer.isOpen());
  if(event.key==='Escape' && viewerOpen) {
    event.preventDefault();
    if (typeof game.closeViewer === 'function') game.closeViewer();
    else renderView.cardViewer.close();
    updateHint();
  } else if(event.key==='Escape' && state.selected) {
    event.preventDefault();
    game.store.closeSelected();
  } else if(event.key==='ArrowLeft' && viewerOpen) {
    event.preventDefault();
    if (typeof game.stepViewerCard === 'function') game.stepViewerCard(-1);
  } else if(event.key==='ArrowRight' && viewerOpen) {
    event.preventDefault();
    if (typeof game.stepViewerCard === 'function') game.stepViewerCard(1);
  } else if((event.key==='Enter' || event.key===' ') && viewerOpen) {
    event.preventDefault();
    const vr=renderView.cardViewer.rect(env.viewport());
    if (vr) game.dispatch(vr.x+vr.w/2, vr.y+vr.h/2);
  } else if((event.key==='ArrowLeft' || event.key==='ArrowRight') && state.tab==='fusion' && !state.selected) {
    event.preventDefault();
    game.store.stepFusionRole(event.key==='ArrowRight' ? 1 : -1);
  } else if(event.key==='ArrowLeft' && state.tab==='today' && state.draw && !game.store.stage() && requireGame('js/today-card.js').dedupeDrawsToday(state.drawsToday).length > 1) {
    event.preventDefault();
    if (typeof game.stepTodayCard === 'function') game.stepTodayCard(-1);
    else game.store.prevTodayDraw();
  } else if(event.key==='ArrowRight' && state.tab==='today' && state.draw && !game.store.stage() && requireGame('js/today-card.js').dedupeDrawsToday(state.drawsToday).length > 1) {
    event.preventDefault();
    if (typeof game.stepTodayCard === 'function') game.stepTodayCard(1);
    else game.store.nextTodayDraw();
  } else if(event.key==='Enter' || event.key===' ') {
    if(state.tab==='today' && state.draw && !game.store.stage()) {
      event.preventDefault();const r=requireGame('js/today-card.js').rect(env.viewport());
      game.dispatch(r.x+r.w/2,r.y+r.h/2);
    }
  }
});
game.store.subscribe(updateHint);
updateHint();
let resizeTicket = null;
new ResizeObserver(() => {
  if (resizeTicket !== null) cancelAnimationFrame(resizeTicket);
  resizeTicket = requestAnimationFrame(() => {
    resizeTicket = null;
    env.refreshMetrics();
    game.resize();
    updateHint();
  });
}).observe(surface);

document.querySelector('#restart').addEventListener('click', () => {
  try { requireGame('js/role-video.js').close(); } catch (_) {}
  game.store.openConfirm({
    title: '重新开始',
    message: '确定要重新开始吗？这会清空当前预览的抽卡记录、图鉴收集、卡牌库存与合成进度。',
    confirmText: '确认清空',
    cancelText: '取消',
    danger: true,
    onConfirm() {
      api.reset();
      try { requireGame('js/fusion.js').clearInventory(); } catch (_) {}
      try { requireGame('js/store.js').clearRoleDates(); } catch (_) {}
      location.reload();
    },
  });
});
document.querySelector('#copy-link').addEventListener('click', async event => {
  const button = event.currentTarget;
  try {
    await navigator.clipboard.writeText(location.href);
    button.textContent = '已复制';
    setTimeout(() => { button.textContent = '复制链接'; }, 1600);
  } catch (_) {
    window.prompt('复制这个地址，邀请朋友体验', location.href);
  }
});
