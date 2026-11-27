import gsap from 'gsap';
import { Draggable } from 'gsap/Draggable';
import { InertiaPlugin } from 'gsap/InertiaPlugin';
import { clamp, fieldBounds, scatterPlan } from './cardGeometry';

gsap.registerPlugin(Draggable, InertiaPlugin);

/* Inset from the wall edges. */
const PAD = 24;

/* Height of a deck card over its width: the frames are 2:1. */
const CARD_RATIO = 0.5;

/* Past this the pile stops growing and the cards pack closer instead. Without
   it, 31 cards on a phone would produce a 8,000px section. */
const MAX_FIELD_HEIGHT = 2800;

const SEED = 7;

export interface DeckController {
	readonly active: boolean;
	enter(): void;
	exit(): void;
	shuffle(): void;
	/** Re-read the visible cards and re-place them, e.g. after a filter. */
	rebuild(): void;
}

interface Plan {
	fieldHeight: number;
	cardWidth: number;
	cardHeight: number;
	scale: number;
	positions: ReturnType<typeof scatterPlan>['positions'];
	bounds: ReturnType<typeof fieldBounds>;
}

const reducedMotion = (): boolean =>
	window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function createDeck(wall: HTMLElement, getItems: () => HTMLElement[]): DeckController {
	let active = false;
	let instances: Draggable[] = [];
	let plan: Plan | null = null;
	let perm: number[] = [];

	const buildPlan = (items: HTMLElement[]): Plan => {
		const fieldWidth = wall.clientWidth || 1200;
		const cardWidth = clamp(fieldWidth * 0.24, 170, 300);
		const cardHeight = cardWidth * CARD_RATIO;

		const layout = scatterPlan({
			fieldWidth,
			count: items.length,
			cardWidth,
			cardHeight,
			pad: PAD,
			minFieldHeight: Math.max(420, Math.min(window.innerHeight * 0.7, 720)),
			maxFieldHeight: MAX_FIELD_HEIGHT,
			seed: SEED,
		});

		const baseWidth = items[0]?.offsetWidth || 624;

		return {
			fieldHeight: layout.fieldHeight,
			cardWidth,
			cardHeight,
			scale: cardWidth / baseWidth,
			positions: layout.positions,
			bounds: fieldBounds(
				cardWidth,
				cardHeight,
				{ width: fieldWidth, height: layout.fieldHeight },
				PAD,
			),
		};
	};

	const killDraggables = (): void => {
		for (const instance of instances) instance.kill();
		instances = [];
	};

	const createDraggables = (items: HTMLElement[]): void => {
		if (!plan) return;
		const { bounds, scale } = plan;

		instances = items.map((item, i) => {
			gsap.set(item, { zIndex: i + 1 });

			return Draggable.create(item, {
				type: 'x,y',
				bounds,
				inertia: true,
				dragClickables: true,
				edgeResistance: 0.9,
				cursor: 'grab',
				activeCursor: 'grabbing',
				onPress() {
					gsap.to(item, { scale: scale * 1.05, duration: 0.25, ease: 'power2.out' });
					gsap.set(item, { zIndex: 999 });
				},
				onRelease() {
					gsap.to(item, { scale, duration: 0.35, ease: 'power2.out' });
				},
			})[0]!;
		});
	};

	const place = (items: HTMLElement[], animate: boolean): void => {
		if (!plan) return;
		const { scale, positions } = plan;

		items.forEach((item, i) => {
			const slot = positions[perm[i] ?? i];
			if (!slot) return;

			if (animate) {
				gsap.to(item, {
					x: slot.x,
					y: slot.y,
					rotation: slot.rotation,
					scale,
					duration: 0.95,
					ease: 'power3.out',
					stagger: 0.012,
				});
			} else {
				gsap.set(item, {
					x: slot.x,
					y: slot.y,
					rotation: slot.rotation,
					scale,
				});
			}
		});
	};

	const enter = (): void => {
		const items = getItems();
		if (items.length === 0) return;

		active = true;
		wall.classList.add('is-deck');
		/* Height first: offsetWidth is only meaningful once the cards are laid
		   out at their deck size. */
		plan = buildPlan(items);
		wall.style.height = `${plan.fieldHeight}px`;

		perm = items.map((_, i) => i);

		items.forEach((item) => {
			gsap.set(item, {
				xPercent: -50,
				yPercent: -50,
				transformOrigin: 'center center',
				force3D: true,
				opacity: 0,
				x: 0,
				y: 0,
				rotation: 0,
				scale: plan!.scale * 0.85,
			});
		});

		gsap.to(items, {
			x: (i: number) => plan!.positions[perm[i]!]!.x,
			y: (i: number) => plan!.positions[perm[i]!]!.y,
			rotation: (i: number) => plan!.positions[perm[i]!]!.rotation,
			scale: plan.scale,
			opacity: 1,
			duration: reducedMotion() ? 0 : 0.9,
			ease: 'power3.out',
			stagger: reducedMotion() ? 0 : 0.012,
			onComplete: () => {
				if (active) createDraggables(items);
			},
		});
	};

	const exit = (): void => {
		const items = getItems();
		active = false;
		killDraggables();

		const finish = (): void => {
			gsap.killTweensOf(items);
			gsap.set(items, { clearProps: 'all' });
			wall.classList.remove('is-deck');
			wall.style.height = '';
			plan = null;

			if (reducedMotion()) return;
			gsap.fromTo(
				items,
				{ opacity: 0 },
				{ opacity: 1, duration: 0.3, stagger: 0.004, clearProps: 'opacity' },
			);
		};

		if (!plan || reducedMotion()) {
			finish();
			return;
		}

		gsap.to(items, {
			opacity: 0,
			scale: plan.scale * 0.9,
			duration: 0.25,
			ease: 'power2.in',
			onComplete: finish,
		});
	};

	const shuffle = (): void => {
		if (!active) return;
		const items = getItems();

		for (let i = perm.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1));
			[perm[i], perm[j]] = [perm[j]!, perm[i]!];
		}

		killDraggables();
		place(items, !reducedMotion());
		window.setTimeout(() => {
			if (active) createDraggables(items);
		}, reducedMotion() ? 0 : 1000);
	};

	const rebuild = (): void => {
		if (!active) return;
		const items = getItems();

		killDraggables();

		if (items.length === 0) {
			wall.style.height = '';
			plan = null;
			return;
		}

		plan = buildPlan(items);
		wall.style.height = `${plan.fieldHeight}px`;
		perm = items.map((_, i) => i);

		items.forEach((item) => {
			gsap.set(item, {
				xPercent: -50,
				yPercent: -50,
				transformOrigin: 'center center',
				force3D: true,
				opacity: 1,
			});
		});

		place(items, !reducedMotion());
		window.setTimeout(() => {
			if (active) createDraggables(items);
		}, reducedMotion() ? 0 : 1000);
	};

	return {
		get active() {
			return active;
		},
		enter,
		exit,
		shuffle,
		rebuild,
	};
}
