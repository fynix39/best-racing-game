// Keyboard input. One job: turn key events into a control state the
// race reads — throttle, steer, boost, and the menu keys.
export function makeInput() {
  const keys = new Set();
  const input = {
    up: false,
    down: false,
    left: false,
    right: false,
    boost: false,
    enter: false,
    escape: false,
    restart: false,
    mute: false,
    anyKey: false,
  };

  function down(e) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
      e.preventDefault();
    }
    if (e.repeat) return;
    keys.add(e.key.toLowerCase());
    input.anyKey = true;
    sync();
    if (e.key === 'Enter') input.enter = true;
    if (e.key === 'Escape') input.escape = true;
    if (e.key.toLowerCase() === 'r') input.restart = true;
    if (e.key.toLowerCase() === 'm') input.mute = true;
  }

  function up(e) {
    keys.delete(e.key.toLowerCase());
    sync();
  }

  function sync() {
    input.up = keys.has('arrowup') || keys.has('w');
    input.down = keys.has('arrowdown') || keys.has('s');
    input.left = keys.has('arrowleft') || keys.has('a');
    input.right = keys.has('arrowright') || keys.has('d');
    input.boost = keys.has(' ');
  }

  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);

  // The race control the physics reads this step.
  input.drive = function drive() {
    return {
      steer: (input.right ? 1 : 0) - (input.left ? 1 : 0),
      throttle: (input.up ? 1 : 0) - (input.down ? 1 : 0),
      boost: input.boost,
    };
  };

  // Edge-triggered keys are consumed after one read.
  input.consume = function consume(name) {
    const value = input[name];
    input[name] = false;
    return value;
  };

  return input;
}
