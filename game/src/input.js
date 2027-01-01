// Arrow keys only; on a phone, tap a side to change lane and swipe up or down to jump or slide.

const KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'jump', ArrowDown: 'slide' };
const SWIPE = 24;

/** Calls onMove('left' | 'right' | 'jump' | 'slide'), onMute() and onStart(), which says whether a screen was waiting. */
export function listenForMoves(target, { onMove, onStart, onMute }) {
	window.addEventListener('keydown', (event) => {
		const { key, repeat } = event;
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		const move = KEYS[key];
		if (move) {
			event.preventDefault();
			if (repeat) return;
			if (move === 'jump' && onStart()) return;
			onMove(move);
		} else if ((key === 'Enter' || key === ' ') && !repeat) {
			event.preventDefault();
			onStart();
		} else if (/^m$/i.test(key) && !repeat) onMute();
	});

	// Each finger is followed on its own. A swipe counts as soon as it is long enough,
	// and the same finger may go straight on into the next one.
	const fingers = new Map();
	target.addEventListener('pointerdown', (event) => {
		fingers.set(event.pointerId, { x: event.clientX, y: event.clientY, used: false });
		target.setPointerCapture?.(event.pointerId);
	});
	target.addEventListener('pointermove', (event) => {
		const finger = fingers.get(event.pointerId);
		if (!finger) return;
		const dx = event.clientX - finger.x;
		const dy = event.clientY - finger.y;
		const upright = Math.abs(dy) > Math.abs(dx);
		const move = upright ? (dy < 0 ? 'jump' : 'slide') : dx < 0 ? 'left' : 'right';
		if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE) return;
		if (move !== finger.last) onMove(move);
		Object.assign(finger, { x: event.clientX, y: event.clientY, used: true, last: move });
	});
	target.addEventListener('pointerup', (event) => {
		const finger = fingers.get(event.pointerId);
		fingers.delete(event.pointerId);
		if (!finger) return;
		// On Title / Game Over screens, even a slightly drifted thumb tap starts cleanly.
		if (onStart()) return;
		if (!finger.used) onMove(event.clientX < window.innerWidth / 2 ? 'left' : 'right');
	});
	target.addEventListener('pointercancel', (event) => fingers.delete(event.pointerId));
	target.addEventListener('contextmenu', (event) => event.preventDefault());
}
