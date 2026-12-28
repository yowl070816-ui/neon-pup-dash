// What the browser keeps between visits. Private windows may refuse.
const PREFIX = 'neon-pup-dash.';

export function recall(name) {
	try {
		return localStorage.getItem(PREFIX + name);
	} catch {
		return null;
	}
}

export function keep(name, value) {
	try {
		localStorage.setItem(PREFIX + name, value);
	} catch {
		// Nothing to be done, and nothing lost now.
	}
}
