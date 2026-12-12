/** PAG 撕包舞台对齐：把舞台内固定的卡包矩形对齐到当前 tearRect。 */

/**
 * tearRect 始终保持卡包宽高比，所以一个均匀缩放就能精确对齐：
 * 舞台内卡包左上角 (packet.x, packet.y) 缩放平移后落在 tearRect 左上角，
 * 卡包尺寸 (packet.width, packet.height) 缩放后等于 tearRect 尺寸。
 * 舞台超出屏幕的部分是透明的，靠画布裁剪。返回值均为设计单位。
 */
function stageRect(tearRect, template) {
  var packet = template.packet;
  var scale = tearRect.h / packet.height;
  return {
    x: tearRect.x - packet.x * scale,
    y: tearRect.y - packet.y * scale,
    w: template.width * scale,
    h: template.height * scale
  };
}

module.exports = { stageRect: stageRect };
