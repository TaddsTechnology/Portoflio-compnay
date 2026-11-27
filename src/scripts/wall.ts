import gsap from 'gsap';
import { createDeck } from './deck';

/**
 * The wall's controls: category filters, the grid/deck switch, and shuffle.
 * Everything here is progressive enhancement — without the script all 31
 * projects render and the chips are inert.
 */
export function initWall(): void {
	const wall = document.querySelector<HTMLElement>('[data-wall]');
	if (!wall) return;

	const chips = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-filter]'));
	const views = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-view]'));
	const shuffleButton = document.querySelector<HTMLButtonElement>('[data-shuffle]');
	const counter = document.querySelector<HTMLElement>('[data-count]');
	const label = document.querySelector<HTMLElement>('[data-count-label]');
	const year = document.querySelector<HTMLElement>('[data-year]');

	const items = (): HTMLElement[] =>
		Array.from(wall.querySelectorAll<HTMLElement>('[data-category]'));
	const visible = (): HTMLElement[] => items().filter((item) => !item.hidden);

	const total = items().length;
	const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

	let view: 'grid' | 'deck' = 'grid';

	const deck = createDeck(wall, visible);

	/* Numbers are positional, so a shuffle renumbers rather than leaving the
	   index in a random order. */
	const renumber = (): void => {
		items().forEach((item, index) => {
			const numeral = item.querySelector<HTMLElement>('.card__num');
			if (numeral) numeral.textContent = String(index + 1).padStart(2, '0');
		});
	};

	const replayRise = (): void => {
		if (reduced.matches) return;
		wall.classList.remove('is-filtering');
		requestAnimationFrame(() => {
			requestAnimationFrame(() => wall.classList.add('is-filtering'));
		});
	};

	const applyFilter = (value: string): void => {
		let shown = 0;

		for (const item of items()) {
			const match = value === 'all' || item.dataset.category === value;
			item.hidden = !match;
			if (match) shown++;
		}

		for (const chip of chips) {
			chip.setAttribute('aria-pressed', String(chip.dataset.filter === value));
		}

		if (counter) counter.textContent = String(shown);
		if (label) label.textContent = value === 'all' ? 'projects' : `of ${total} projects`;
		if (year) year.hidden = value !== 'all';

		if (deck.active) deck.rebuild();
		else replayRise();
	};

	const setView = (next: 'grid' | 'deck'): void => {
		if (view === next) return;
		view = next;

		for (const button of views) {
			button.setAttribute('aria-pressed', String(button.dataset.view === next));
		}

		if (next === 'deck') deck.enter();
		else deck.exit();
	};

	const shuffleGrid = (): void => {
		const ordered = items();
		const first = new Map<HTMLElement, DOMRect>();

		if (!reduced.matches) {
			for (const item of ordered) {
				if (!item.hidden) first.set(item, item.getBoundingClientRect());
			}
		}

		for (let i = ordered.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1));
			const swap = ordered[i]!;
			ordered[i] = ordered[j]!;
			ordered[j] = swap;
		}

		for (const item of ordered) wall.appendChild(item);

		/* FLIP: measure, reorder, then play every card from where it was. */
		if (!reduced.matches) {
			for (const item of ordered) {
				const from = first.get(item);
				if (!from) continue;
				const to = item.getBoundingClientRect();
				const dx = from.left - to.left;
				const dy = from.top - to.top;
				if (dx === 0 && dy === 0) continue;
				gsap.fromTo(
					item,
					{ x: dx, y: dy },
					{ x: 0, y: 0, duration: 0.6, ease: 'power3.out', clearProps: 'transform' },
				);
			}
		}

		renumber();
	};

	shuffleButton?.addEventListener('click', () => {
		if (view === 'deck') deck.shuffle();
		else shuffleGrid();
	});

	for (const chip of chips) {
		chip.addEventListener('click', () => applyFilter(chip.dataset.filter ?? 'all'));
	}

	for (const button of views) {
		button.addEventListener('click', () => {
			setView(button.dataset.view === 'deck' ? 'deck' : 'grid');
		});
	}

	/* Width only: the deck feeds its own height back into the layout. */
	let lastWidth = wall.clientWidth;
	window.addEventListener('resize', () => {
		const width = wall.clientWidth;
		if (width === lastWidth) return;
		lastWidth = width;
		if (deck.active) deck.rebuild();
	});
}
