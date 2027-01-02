/**
 * 故事线解锁的纯逻辑模块（零画布依赖，可直接单测）。
 *
 * 扩展说明（2卡测试 -> 未来18卡）：
 * - 本轮 2 卡测试：普绪克与厄洛斯（psycheeros）为希腊包故事卡，story-data.js 中
 *   全部 12 章 + 尾声的 cardId 均指向 "psycheeros"，拥有该卡（owned / times > 0）即解锁全文。
 * - 雅典娜（athena）暂无故事，storyForRole("athena") 返回 null，详情不显示故事区。
 * - 克洛诺斯、赫柏的小故事另存 role-stories.js，各自拥有时解锁，不改普绪克原稿。
 * - 未来 18 卡：只需将故事中每章的 cardId 改为对应章节插画卡 id，
 *   storyUnlockState 与 UI 均无需改动即可按章解锁并统计 x/12 进度。
 */

var storyData = require("./story-data.js");
var stories = Object.assign({}, storyData.stories, require("../data/role-stories.js"));

function normalizeOwnedIds(input) {
  var map = Object.create(null);
  if (!input) return map;

  if (typeof Set === "function" && input instanceof Set) {
    input.forEach(function (id) {
      if (typeof id === "string" && id) map[id] = true;
    });
    return map;
  }

  if (Array.isArray(input)) {
    for (var i = 0; i < input.length; i++) {
      var item = input[i];
      if (typeof item === "string" && item) {
        map[item] = true;
      } else if (item && typeof item === "object") {
        var cid = item.id || item.roleId;
        if (cid && (item.owned === true || (typeof item.times === "number" && item.times > 0))) {
          map[cid] = true;
        }
      }
    }
    return map;
  }

  if (typeof input === "object") {
    // 支持直接传入 store.state
    if (input.collection && Array.isArray(input.collection.cards)) {
      var cards = input.collection.cards;
      for (var ci = 0; ci < cards.length; ci++) {
        var c = cards[ci];
        if (c && c.id && (c.owned === true || (typeof c.times === "number" && c.times > 0))) {
          map[c.id] = true;
        }
      }
    }
    if (input.roleTimes && typeof input.roleTimes === "object") {
      var rtKeys = Object.keys(input.roleTimes);
      for (var ri = 0; ri < rtKeys.length; ri++) {
        var rk = rtKeys[ri];
        if (Number(input.roleTimes[rk]) > 0) map[rk] = true;
      }
    }
    if (input.stats && Array.isArray(input.stats.collected)) {
      var col = input.stats.collected;
      for (var si = 0; si < col.length; si++) {
        var sc = col[si];
        if (sc && sc.roleId && Number(sc.times) > 0) map[sc.roleId] = true;
      }
    }
    if (Array.isArray(input.drawsToday)) {
      for (var di = 0; di < input.drawsToday.length; di++) {
        var d = input.drawsToday[di];
        if (d && d.role && d.role.id) map[d.role.id] = true;
      }
    }
    if (input.draw && input.draw.role && input.draw.role.id) {
      map[input.draw.role.id] = true;
    }
    if (input.id && (input.owned === true || (typeof input.times === "number" && input.times > 0))) {
      map[input.id] = true;
    }
    // 普通映射表 { roleId: true / times }
    var isStateLike = Boolean(input.collection || input.stats || input.roleTimes || input.drawsToday || input.draw || input.id);
    if (!isStateLike) {
      var keys = Object.keys(input);
      for (var ki = 0; ki < keys.length; ki++) {
        var k = keys[ki];
        var v = input[k];
        if (v === true || (typeof v === "number" && v > 0)) map[k] = true;
      }
    }
  }

  return map;
}

function allStories() {
  var keys = Object.keys(stories);
  var out = [];
  for (var i = 0; i < keys.length; i++) {
    if (stories[keys[i]]) out.push(stories[keys[i]]);
  }
  return out;
}

function getStory(storyOrRoleId) {
  if (storyOrRoleId && typeof storyOrRoleId === "object" && Array.isArray(storyOrRoleId.chapters)) {
    return storyOrRoleId;
  }
  var key = typeof storyOrRoleId === "string" ? storyOrRoleId : (storyOrRoleId && storyOrRoleId.id) || "psycheeros";
  if (stories[key]) return stories[key];
  var list = allStories();
  for (var i = 0; i < list.length; i++) {
    var st = list[i];
    if (st.id === key || st.packId === key || st.roleId === key) return st;
    for (var j = 0; j < (st.chapters || []).length; j++) {
      if (st.chapters[j] && st.chapters[j].cardId === key) return st;
    }
  }
  return null;
}

/** 仅返回与指定角色绑定的故事；雅典娜等暂无故事的角色返回 null。 */
function storyForRole(roleOrId) {
  var id = typeof roleOrId === "string" ? roleOrId : (roleOrId && roleOrId.id) || "";
  if (!id) return null;
  if (stories[id]) return stories[id];
  var list = allStories();
  for (var i = 0; i < list.length; i++) {
    var st = list[i];
    if (st.roleId === id) return st;
    var chapters = st.chapters || [];
    for (var j = 0; j < chapters.length; j++) {
      if (chapters[j] && chapters[j].cardId === id) return st;
    }
  }
  return null;
}

function isChapterUnlocked(chapter, ownedMap, fallbackRoleId) {
  if (!chapter || !ownedMap) return false;
  if (Array.isArray(chapter.cardIds) && chapter.cardIds.length) {
    if (chapter.unlockMode === "any") {
      for (var i = 0; i < chapter.cardIds.length; i++) {
        if (ownedMap[chapter.cardIds[i]]) return true;
      }
      return false;
    }
    for (var j = 0; j < chapter.cardIds.length; j++) {
      if (!ownedMap[chapter.cardIds[j]]) return false;
    }
    return true;
  }
  if (typeof chapter.cardId === "string" && chapter.cardId) {
    return Boolean(ownedMap[chapter.cardId]);
  }
  if (fallbackRoleId) {
    return Boolean(ownedMap[fallbackRoleId]);
  }
  return false;
}

/**
 * 纯函数：根据已拥有角色列表计算故事线各章节解锁状态。
 * - 未解锁章节只返回标题，paragraphs 为空数组（UI 绝不渲染正文）。
 * - 已解锁章节返回完整段落数组。
 */
function storyUnlockState(ownedRoleIds, storyOrRoleId) {
  var story = getStory(storyOrRoleId || "psycheeros");
  if (!story) return null;
  var ownedMap = normalizeOwnedIds(ownedRoleIds);
  var rawChapters = Array.isArray(story.chapters) ? story.chapters : [];
  var chapters = [];
  var totalCount = 0;
  var unlockedCount = 0;
  var totalSections = rawChapters.length;
  var unlockedSections = 0;

  for (var i = 0; i < rawChapters.length; i++) {
    var ch = rawChapters[i];
    var unlocked = isChapterUnlocked(ch, ownedMap, story.roleId);
    var isEpilogue = Boolean(ch.isEpilogue);
    if (!isEpilogue) {
      totalCount++;
      if (unlocked) unlockedCount++;
    }
    if (unlocked) unlockedSections++;
    chapters.push({
      id: ch.id,
      index: ch.index || i + 1,
      isEpilogue: isEpilogue,
      title: ch.title,
      cardId: ch.cardId || null,
      unlocked: unlocked,
      paragraphs: unlocked ? ch.paragraphs.slice() : [],
    });
  }

  // 若故事全为非尾声或含尾声：主章节全解锁即达成集齐（若尾声另有独立绑定也一并要求解锁）
  var allMainUnlocked = totalCount > 0 && unlockedCount >= totalCount;
  var allUnlocked = allMainUnlocked && unlockedSections >= totalSections;

  return {
    storyId: story.id,
    packId: story.packId || "greek",
    roleId: story.roleId || "",
    unlockName: story.unlockName || "普绪克",
    title: story.title || "",
    subtitleEn: story.subtitleEn || "",
    subtitleZh: story.subtitleZh || "",
    unlockedCount: unlockedCount,
    totalCount: totalCount,
    unlockedSections: unlockedSections,
    totalSections: totalSections,
    allUnlocked: allUnlocked,
    progressText: unlockedCount + "/" + totalCount,
    chapters: chapters,
  };
}

module.exports = {
  normalizeOwnedIds: normalizeOwnedIds,
  getStory: getStory,
  storyForRole: storyForRole,
  isChapterUnlocked: isChapterUnlocked,
  storyUnlockState: storyUnlockState,
};
