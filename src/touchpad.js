/* Relative touchpad for precise pointer movement and tap-to-click. */
(function (root) {
  'use strict';
  function createTouchpad(options) {
    var canvas = options.canvas, pad = options.pad;
    var width = options.width, height = options.height;
    var sensitivity = 0.75, tapDistance = 6, tapTime = 300;
    var cursor = { x:width / 2, y:height / 2 }, touch = null;

    function clientPosition() {
      var rect = canvas.getBoundingClientRect();
      return { x:rect.left + cursor.x / width * rect.width, y:rect.top + cursor.y / height * rect.height };
    }
    function dispatchMouse(type, position) {
      var point = position || clientPosition();
      var init = {clientX:point.x, clientY:point.y, button:0, buttons:type === 'mousedown' ? 1 : 0, bubbles:true, cancelable:true};
      canvas.dispatchEvent(new MouseEvent(type, init));
      try { canvas.dispatchEvent(new PointerEvent(type === 'mousemove' ? 'pointermove' : type === 'mousedown' ? 'pointerdown' : 'pointerup', init)); } catch (err) {}
    }
    canvas.addEventListener('mousemove', function (event) {
      var rect = canvas.getBoundingClientRect();
      cursor.x = Math.max(0, Math.min(width - 1, (event.clientX - rect.left) / rect.width * width));
      cursor.y = Math.max(0, Math.min(height - 1, (event.clientY - rect.top) / rect.height * height));
    });
    pad.addEventListener('pointerdown', function (event) {
      event.preventDefault();
      if (touch) return;
      options.focus();
      touch = {id:event.pointerId, startX:event.clientX, startY:event.clientY,
        x:event.clientX, y:event.clientY, started:performance.now(), travel:0};
      try { pad.setPointerCapture(event.pointerId); } catch (err) {}
      dispatchMouse('mousemove');
    });
    pad.addEventListener('pointermove', function (event) {
      if (!touch || touch.id !== event.pointerId) return;
      event.preventDefault();
      var dx = event.clientX - touch.x, dy = event.clientY - touch.y;
      touch.x = event.clientX; touch.y = event.clientY;
      touch.travel = Math.max(touch.travel, Math.hypot(event.clientX - touch.startX, event.clientY - touch.startY));
      if (dx || dy) {
        cursor.x = Math.max(0, Math.min(width - 1, cursor.x + dx * sensitivity));
        cursor.y = Math.max(0, Math.min(height - 1, cursor.y + dy * sensitivity));
        dispatchMouse('mousemove');
      }
    });
    function finish(event, cancelled) {
      if (!touch || touch.id !== event.pointerId) return;
      var ended = touch; touch = null;
      if (!cancelled && performance.now() - ended.started < tapTime && ended.travel < tapDistance) {
        // PT2 reads cursor position before processing the click, once per frame.
        var point = clientPosition();
        dispatchMouse('mousemove', point);
        setTimeout(function () { dispatchMouse('mousedown', point); dispatchMouse('mouseup', point); dispatchMouse('click', point); }, 50);
      }
    }
    pad.addEventListener('pointerup', function (event) { finish(event, false); });
    pad.addEventListener('pointercancel', function (event) { finish(event, true); });
    pad.addEventListener('lostpointercapture', function (event) { finish(event, true); });
    pad.addEventListener('contextmenu', function (event) { event.preventDefault(); });
    root.addEventListener('blur', function () { touch = null; });
  }
  root.createPT2Touchpad = createTouchpad;
})(window);
