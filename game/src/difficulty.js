// The 60-second difficulty curve: four districts, each faster and busier, then a double-score sprint.

export const RUN_SECONDS = 60;
export const SPRINT_SECONDS = 10;
export const DISTRICT_SECONDS = 15;

/**
 * speed: metres a second. rowSeconds: time between two rows of hazards. crowd: chance that a lane off
 * the safe path is blocked. trick: chance that the safe path itself asks for a jump or a slide.
 * block, leap, duck, wide: what may stand there to go round, over or under, and what bars the whole street.
 * ramp: chance of a ramp on the safe path. dropEvery: rows from doorstep to doorstep. rush: chance of a rush order.
 */
export const DISTRICTS = [
	{
		name: 'LANTERN ROW', speed: 23, rowSeconds: 1.16, crowd: 0.42, trick: 0.3, dropEvery: 3, rush: 0.5,
		block: ['truck', 'cart'], leap: ['low'], duck: ['high'], wide: [], ramp: 0.34,
		glow: '#9a8cff',
	},
	{
		name: 'NOODLE DOCKS', speed: 29, rowSeconds: 1.0, crowd: 0.58, trick: 0.42, dropEvery: 3, rush: 0.5,
		block: ['truck', 'cart'], leap: ['low', 'scooter', 'scooter'], duck: ['high', 'drone', 'drone'], wide: [], ramp: 0.26,
		glow: '#2fe4ff',
	},
	{
		name: 'ARCADE HILL', speed: 35, rowSeconds: 0.88, crowd: 0.72, trick: 0.52, dropEvery: 3, rush: 0.5,
		block: ['truck', 'cart'], leap: ['low', 'scooter'], duck: ['high', 'drone'], wide: ['beam', 'beam'], ramp: 0.26,
		glow: '#6fa8ff',
	},
	{
		name: 'SUNRISE LINE', speed: 41, rowSeconds: 0.8, crowd: 0.82, trick: 0.6, dropEvery: 3, rush: 0.5,
		block: ['truck', 'cart'], leap: ['low', 'scooter'], duck: ['high', 'drone'], wide: ['beam', 'boom', 'boom'], ramp: 0.26,
		glow: '#d4b4ff',
	},
];

const SPRINT = { ...DISTRICTS[3], speed: 49, rowSeconds: 0.8, crowd: 0.8, trick: 0.45, dropEvery: 3, rush: 0.5 };

export function difficultyAt(elapsed) {
	const index = Math.min(DISTRICTS.length - 1, Math.max(0, Math.floor(elapsed / DISTRICT_SECONDS)));
	const sprint = elapsed >= RUN_SECONDS - SPRINT_SECONDS;
	const district = DISTRICTS[index];
	return { index, sprint, district, ...(sprint ? SPRINT : district) };
}
