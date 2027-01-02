/** Runtime portrait cache. Source URLs version the files independently of BUILD_TAG. */
function load(w, img, url, ready, failed) {
  var fs, path;
  try {
    if (w.env && w.env.USER_DATA_PATH && typeof w.downloadFile === 'function' && typeof w.getFileSystemManager === 'function') {
      fs = w.getFileSystemManager();
      if (typeof fs.accessSync === 'function') path = w.env.USER_DATA_PATH + '/portrait-' + encodeURIComponent(url);
    }
  } catch (_) {}
  var local = false, downloaded = false, ended = false;
  function remove() {
    try { if (fs && fs.unlinkSync) fs.unlinkSync(path); } catch (_) {}
  }
  function assign(source, isLocal) {
    local = isLocal;
    try { img.src = source; } catch (_) { img.onerror(); }
  }
  function download() {
    downloaded = true;
    try {
      w.downloadFile({url: url, filePath: path, success: function (result) {
        if (ended) return;
        if (result.statusCode >= 200 && result.statusCode < 300) assign(result.filePath || path, true);
        else { remove(); assign(url, false); }
      }, fail: function () { if (!ended) { remove(); assign(url, false); } }});
    } catch (_) { remove(); assign(url, false); }
  }
  img.onload = function () { if (!ended) { ended = true; ready(); } };
  img.onerror = function () {
    if (ended) return;
    if (local) {
      remove();
      if (!downloaded) { download(); return; }
    }
    ended = true; failed();
  };
  if (!path) { assign(url, false); return; }
  try { fs.accessSync(path); } catch (_) { download(); return; }
  assign(path, true);
}
module.exports = {load: load};
