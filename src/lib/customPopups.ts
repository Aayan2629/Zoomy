/**
 * Zoomy "Make your own" pop-ups.
 *
 * 1. My pop-ups: images the user uploaded (PNG/JPG/GIF/WebP), kept on this
 *    computer so they can be dropped into any project again with one click.
 * 2. Entrance: how the user's own pop-ups come in (animation, side, speed).
 *
 * Both live in localStorage. Images are stored as data URLs, so each one is
 * capped (MAX_IMAGE_BYTES) to keep storage from filling up; if storage is full
 * the pop-up still gets added to the video, it just isn't remembered.
 */
import { useSyncExternalStore } from "react";
import type { PopupAnimation, PopupAnimationFrom } from "@/components/video-editor/types";

export const MAX_IMAGE_BYTES = 1.5 * 1024 * 1024;
const IMAGES_KEY = "zoomy.customPopups.v1";
const ENTRANCE_KEY = "zoomy.entrance.v1";

export interface CustomPopupImage {
	id: string;
	name: string;
	dataUrl: string;
	width: number;
	height: number;
}

export interface Entrance {
	animation: PopupAnimation;
	from: PopupAnimationFrom;
	ms: number;
}

export const DEFAULT_ENTRANCE: Entrance = { animation: "pop", from: "auto", ms: 420 };

// ------------------------------------------------------------ tiny store helper

function createStore<T>(key: string, fallback: T, isValid: (value: unknown) => value is T) {
	let value: T | null = null;
	const listeners = new Set<() => void>();
	const get = (): T => {
		if (value !== null) return value;
		try {
			const raw = globalThis.localStorage?.getItem(key);
			const parsed: unknown = raw ? JSON.parse(raw) : null;
			value = isValid(parsed) ? parsed : fallback;
		} catch {
			value = fallback;
		}
		return value;
	};
	/** Returns false if it couldn't be saved (e.g. storage full). */
	const set = (next: T): boolean => {
		value = next;
		let saved = true;
		try {
			globalThis.localStorage?.setItem(key, JSON.stringify(next));
		} catch {
			saved = false;
		}
		for (const listener of listeners) listener();
		return saved;
	};
	const subscribe = (listener: () => void) => {
		listeners.add(listener);
		return () => listeners.delete(listener);
	};
	const reset = () => {
		value = null;
		listeners.clear();
	};
	return { get, set, subscribe, reset };
}

const isImageList = (value: unknown): value is CustomPopupImage[] =>
	Array.isArray(value) &&
	value.every(
		(item) =>
			item &&
			typeof item.id === "string" &&
			typeof item.dataUrl === "string" &&
			item.dataUrl.startsWith("data:image/"),
	);

const ANIMATIONS = ["none", "slide", "fade", "pop", "scale", "bounce", "spring"];
const SIDES = ["auto", "left", "right", "top", "bottom"];
const isEntrance = (value: unknown): value is Entrance =>
	!!value &&
	typeof value === "object" &&
	ANIMATIONS.includes((value as Entrance).animation) &&
	SIDES.includes((value as Entrance).from) &&
	typeof (value as Entrance).ms === "number";

const images = createStore<CustomPopupImage[]>(IMAGES_KEY, [], isImageList);
const entrance = createStore<Entrance>(ENTRANCE_KEY, DEFAULT_ENTRANCE, isEntrance);

// ------------------------------------------------------------ public API

export function useCustomPopupImages() {
	return useSyncExternalStore(images.subscribe, images.get, images.get);
}

export function useEntrance() {
	return useSyncExternalStore(entrance.subscribe, entrance.get, entrance.get);
}

export function setEntrance(next: Partial<Entrance>) {
	entrance.set({ ...entrance.get(), ...next });
}

export function getEntrance(): Entrance {
	return entrance.get();
}

/** Remember an uploaded image. Returns false when it couldn't be stored. */
export function saveCustomPopupImage(image: Omit<CustomPopupImage, "id">): boolean {
	const entry: CustomPopupImage = {
		...image,
		id: `img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
		name: image.name.slice(0, 40),
	};
	const saved = images.set([...images.get(), entry]);
	if (!saved) images.set(images.get().filter((item) => item.id !== entry.id));
	return saved;
}

export function deleteCustomPopupImage(id: string) {
	images.set(images.get().filter((item) => item.id !== id));
}

/** Read a picked file as a data URL plus its pixel size. */
export function readImageFile(
	file: File,
): Promise<{ dataUrl: string; width: number; height: number }> {
	return new Promise((resolve, reject) => {
		if (!file.type.startsWith("image/")) {
			reject(new Error("not-an-image"));
			return;
		}
		const reader = new FileReader();
		reader.onerror = () => reject(new Error("read-failed"));
		reader.onload = () => {
			const dataUrl = String(reader.result ?? "");
			const img = new Image();
			img.onload = () =>
				resolve({ dataUrl, width: img.naturalWidth || 1, height: img.naturalHeight || 1 });
			img.onerror = () => reject(new Error("decode-failed"));
			img.src = dataUrl;
		};
		reader.readAsDataURL(file);
	});
}

/**
 * Box size (% of a 16:9 frame) for an image pop-up: about a quarter of the
 * frame wide, keeping the picture's shape, never taller than 60% of the frame.
 */
export function sizeForImage(width: number, height: number) {
	const aspect = height / Math.max(1, width);
	let w = 25;
	let h = w * aspect * (16 / 9);
	if (h > 60) {
		h = 60;
		w = h / (aspect * (16 / 9));
	}
	return { width: Math.max(4, w), height: Math.max(4, h) };
}

/** For tests. */
export function __resetCustomPopupsForTests() {
	images.reset();
	entrance.reset();
}
