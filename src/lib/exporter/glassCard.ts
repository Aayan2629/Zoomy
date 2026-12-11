/**
 * Zoomy pop-up design: liquid glass cards, in/out animations and "pinned" pop-ups.
 *
 * Everything here is shared by the exporter (canvas drawing) and the editor
 * preview (CSS), so what you see while editing is what ends up in the video.
 *
 * Quick map:
 *  - resolveGlass()        style fields  -> concrete colours/sizes for a glass card
 *  - drawGlassPanel()      draws a glass card on a canvas (export)
 *  - getGlassPreviewStyle()same card as CSS (preview)
 *  - getPopupAnimation()   where a pop-up is in its in/out animation at a time
 *  - needsFrameComposite() which pop-ups the exporter must redraw every frame
 */
import type {
	AnnotationRegion,
	AnnotationTextStyle,
	GlassTint,
	PopupAnimation,
} from "@/components/video-editor/types";
import { drawSquircleOnCanvas, SQUIRCLE_RADIUS_SCALE } from "@/lib/geometry/squircle";

// ---------------------------------------------------------------- defaults

/** Default in-animation length (ms). Out is shorter so cards leave crisply. */
export const GLASS_ENTER_MS = 420;
export const GLASS_EXIT_MS = 260;
/** How far (fraction of card width/height) a "slide" travels. */
export const GLASS_SLIDE_DISTANCE = 0.18;
/** Default backdrop blur at 1920px-wide recording size. */
export const GLASS_BLUR_PX = 26;
/** Default corner radius at 1920px-wide recording size. */
export const GLASS_MIN_RADIUS = 22;

const GLASS_DEFAULTS: Record<GlassTint, { tint: string; opacity: number }> = {
	light: { tint: "#FFFFFF", opacity: 0.3 },
	dark: { tint: "#141418", opacity: 0.5 },
};

// ---------------------------------------------------------------- glass look

export interface ResolvedGlass {
	blurPx: number; // at 1920px-wide size; multiply by the scale factor
	radius: number; // at 1920px-wide size
	top: string; // tint colour at the top of the card
	bottom: string; // tint colour at the bottom
	rimTop: string;
	rimBottom: string;
	/** Rim brightness at the bottom-right corner (second specular highlight). */
	rimCorner: string;
	/** Thin dark outline so light cards still read on white backgrounds. */
	hairline: string;
	shadow: string;
	shadowStrength: number; // 0..1, scales blur/offset of the shadow
	/** Zoomy soft shadow: true when the user picked a shadow colour. */
	softShadow: boolean;
	/** Soft shadow layers: a wide faint one and a small tight "contact" one. */
	shadowWide: string;
	shadowContact: string;
}

function clamp(value: number, min: number, max: number) {
	return Math.max(min, Math.min(max, value));
}

/** "#RRGGBB" / "#RGB" -> [r, g, b]. Falls back to white on anything odd. */
export function hexToRgb(hex: string | undefined): [number, number, number] {
	const raw = (hex ?? "").trim().replace(/^#/, "");
	const full =
		raw.length === 3
			? raw
					.split("")
					.map((c) => c + c)
					.join("")
			: raw.slice(0, 6);
	if (!/^[0-9a-fA-F]{6}$/.test(full)) return [255, 255, 255];
	return [
		Number.parseInt(full.slice(0, 2), 16),
		Number.parseInt(full.slice(2, 4), 16),
		Number.parseInt(full.slice(4, 6), 16),
	];
}

const rgba = ([r, g, b]: [number, number, number], a: number) =>
	`rgba(${r},${g},${b},${clamp(a, 0, 1).toFixed(3)})`;

/** Turn the (optional) style fields into concrete numbers and colours. */
export function resolveGlass(style: AnnotationTextStyle): ResolvedGlass | null {
	if (!style.glass) return null;
	const base = GLASS_DEFAULTS[style.glass] ?? GLASS_DEFAULTS.light;
	const rgb = hexToRgb(style.glassTintColor ?? base.tint);
	const opacity = clamp(style.glassOpacity ?? base.opacity, 0, 1);
	// Light tints look like real glass when brighter at the top;
	// dark tints look better slightly heavier at the bottom.
	const isLight = (rgb[0] * 299 + rgb[1] * 587 + rgb[2] * 114) / 1000 > 140;
	const rim = clamp(style.glassRim ?? 0.8, 0, 1);
	const shadow = clamp(style.glassShadow ?? 0.6, 0, 1);
	// Soft shadow colour (like a C struct of 3 bytes); only used when set.
	const shadowRgb = hexToRgb(style.glassShadowColor ?? "#3C3278");
	return {
		blurPx: clamp(style.glassBlur ?? GLASS_BLUR_PX, 0, 80),
		radius: clamp(style.glassRadius ?? Math.max(GLASS_MIN_RADIUS, style.borderRadius), 0, 200),
		// Apple's materials are an even frost, only slightly lighter at the top.
		top: rgba(rgb, isLight ? opacity * 1.08 : opacity * 0.94),
		bottom: rgba(rgb, isLight ? opacity * 0.9 : opacity * 1.06),
		rimTop: `rgba(255,255,255,${(rim * (isLight ? 0.9 : 0.5)).toFixed(3)})`,
		rimBottom: `rgba(255,255,255,${(rim * (isLight ? 0.35 : 0.14)).toFixed(3)})`,
		rimCorner: `rgba(255,255,255,${(rim * (isLight ? 0.5 : 0.28)).toFixed(3)})`,
		hairline: isLight ? "rgba(0,0,0,0.08)" : "rgba(0,0,0,0.35)",
		shadow: `rgba(0,0,0,${(shadow * (isLight ? 0.24 : 0.45)).toFixed(3)})`,
		shadowStrength: shadow,
		softShadow: !!style.glassShadowColor,
		shadowWide: rgba(shadowRgb, 0.22 * shadow),
		shadowContact: rgba(shadowRgb, 0.12 * shadow),
	};
}

/**
 * Soft shadow sizes at 1920px-wide size, shared by export and preview so they
 * match. Think of it as two blurred copies of the card under it: one big and
 * pushed down (the "glow" on the floor), one small and close (the contact).
 */
export function getSoftShadowLayers(glass: ResolvedGlass) {
	const s = glass.shadowStrength;
	return [
		{ color: glass.shadowWide, blur: 80 * s, offsetY: 34 * s },
		{ color: glass.shadowContact, blur: 14 * s, offsetY: 5 * s },
	];
}

export function isGlassAnnotation(annotation: AnnotationRegion): boolean {
	return annotation.type === "text" && !!annotation.style?.glass;
}

/** Text pop-ups that use the icon / title+subtitle card layout. */
export function isRichCard(annotation: AnnotationRegion): boolean {
	return (
		annotation.type === "text" &&
		(!!annotation.style?.icon?.trim() ||
			annotation.style?.cardLayout === "title" ||
			annotation.style?.cardLayout === "apple" ||
			annotation.style?.cardLayout === "label")
	);
}

// ---------------------------------------------------------------- animation

/** The animation actually used: glass cards slide by default, others don't move. */
export function getEffectiveAnimation(annotation: AnnotationRegion): PopupAnimation {
	if (annotation.type === "blur") return "none";
	return annotation.style?.animation ?? (isGlassAnnotation(annotation) ? "slide" : "none");
}

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
/** Overshoots past 1 then settles, for "pop" and "bounce". */
const easeOutBack = (t: number, s = 1.70158) => 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2;

export interface PopupAnimationState {
	/** 0..1 opacity multiplier. */
	alpha: number;
	/** Offset as a fraction of the card's width (x) and height (y). */
	offsetX: number;
	offsetY: number;
	/** Scale around the card's centre. */
	scale: number;
	/** Extra rotation in degrees from the animation (on top of the pop-up's own tilt). */
	rotate: number;
}

export const STILL: PopupAnimationState = { alpha: 1, offsetX: 0, offsetY: 0, scale: 1, rotate: 0 };

/** The pop-up's own tilt in degrees (0 for arrows/blur, which handle angles differently). */
export function getPopupTilt(annotation: AnnotationRegion): number {
	if (annotation.type === "figure" || annotation.type === "blur") return 0;
	const tilt = annotation.style?.rotation ?? 0;
	return Number.isFinite(tilt) ? tilt : 0;
}

/**
 * Where a pop-up is in its in/out animation at `timeMs`.
 * Short pop-ups get shorter animations so in and out never overlap.
 */
export function getPopupAnimation(
	annotation: AnnotationRegion,
	timeMs: number,
): PopupAnimationState {
	const kind = getEffectiveAnimation(annotation);
	if (kind === "none") return STILL;

	const duration = Math.max(1, annotation.endMs - annotation.startMs);
	const wanted = clamp(annotation.style?.animationMs ?? GLASS_ENTER_MS, 80, 3000);
	const enterMs = Math.min(wanted, duration * 0.4);
	const exitMs = Math.min(wanted * (GLASS_EXIT_MS / GLASS_ENTER_MS), duration * 0.3);
	const tIn = clamp((timeMs - annotation.startMs) / Math.max(1, enterMs), 0, 1);
	const tOut = clamp((annotation.endMs - timeMs) / Math.max(1, exitMs), 0, 1);
	const fadeOut = easeOutCubic(tOut);

	// Direction: explicit side, or "auto" = the side of the frame the card sits on.
	let from = annotation.style?.animationFrom ?? "auto";
	// Apple notifications drop in from the top unless told otherwise.
	if (from === "auto" && kind === "spring") from = "top";
	if (from === "auto") {
		from = annotation.position.x + annotation.size.width / 2 >= 50 ? "right" : "left";
	}
	const dirX = from === "left" ? -1 : from === "right" ? 1 : 0;
	const dirY = from === "top" ? -1 : from === "bottom" ? 1 : 0;

	switch (kind) {
		case "elastic": {
			// Zoomy elastic pop: a real damped spring on the size, so it goes
			// small -> big -> a bit small -> settles. Worked out with a formula
			// (not step by step), so any video frame can be computed directly,
			// a bit like evaluating a closed-form function in R instead of a loop.
			const elapsedSec = Math.max(0, timeMs - annotation.startMs) / 1000;
			const bounce = clamp(annotation.style?.animationBounce ?? 0.55, 0, 1);
			// "Speed" slider: a longer time = a slower spring.
			const speed = GLASS_ENTER_MS / wanted;
			const start = 0.4; // starts at 40% size
			const zeta = 0.85 - 0.7 * bounce; // damping: lower = more wobble
			const omega = 2 * Math.PI * 1.7 * speed; // stiffness
			const wd = omega * Math.sqrt(1 - zeta * zeta);
			const decay = Math.exp(-zeta * omega * elapsedSec);
			const spring =
				1 -
				(1 - start) *
					decay *
					(Math.cos(wd * elapsedSec) + ((zeta * omega) / wd) * Math.sin(wd * elapsedSec));
			return {
				alpha: Math.min(clamp(elapsedSec / 0.12, 0, 1), fadeOut),
				offsetX: 0,
				offsetY: 0,
				// Leaves with a quick shrink while fading.
				scale: Math.max(0, spring) * (0.85 + 0.15 * fadeOut),
				rotate: 0,
			};
		}
		case "spin": {
			// "Turns and pops in": starts small and turned away, spins round to its
			// angle while growing, overshoots a touch, then settles. Leaves with a
			// small twist while shrinking. Direction follows the side it comes from.
			const e = easeOutBack(tIn, 1.6);
			const turn = dirX < 0 || dirY > 0 ? 1 : -1;
			return {
				alpha: Math.min(clamp(tIn * 3, 0, 1), fadeOut),
				offsetX: 0,
				offsetY: 0,
				scale: Math.max(0, 0.3 + 0.7 * e) * (0.85 + 0.15 * fadeOut),
				rotate: (1 - e) * 140 * turn + (1 - fadeOut) * 25 * -turn,
			};
		}
		case "spring": {
			// Apple-style notification: springs in from its edge with a tiny
			// overshoot, then slides back out the same way while fading.
			const e = easeOutBack(tIn, 1.25);
			const travel = (1 - e) * 1.1 + (1 - fadeOut) * 0.6;
			const dy = dirX === 0 ? dirY || -1 : 0;
			return {
				alpha: Math.min(clamp(tIn * 2.5, 0, 1), fadeOut),
				offsetX: travel * dirX,
				offsetY: travel * dy,
				scale: 0.97 + 0.03 * Math.min(1, e),
				rotate: 0,
			};
		}
		case "fade":
			return { ...STILL, alpha: Math.min(easeOutCubic(tIn), fadeOut) };
		case "scale": {
			const e = easeOutCubic(tIn);
			return { ...STILL, alpha: Math.min(e, fadeOut), scale: 0.85 + 0.15 * e };
		}
		case "pop": {
			const e = easeOutBack(tIn, 2.2);
			return {
				...STILL,
				alpha: Math.min(clamp(tIn * 3, 0, 1), fadeOut),
				scale: Math.max(0, 0.6 + 0.4 * e) * (0.9 + 0.1 * fadeOut),
			};
		}
		case "bounce": {
			// Drops in from its side and overshoots a little, like it landed.
			const e = easeOutBack(tIn, 2.6);
			const travel = (1 - e) * 0.35;
			return {
				alpha: Math.min(clamp(tIn * 2.5, 0, 1), fadeOut),
				offsetX: travel * dirX,
				offsetY: travel * (dirX === 0 ? dirY || -1 : 0),
				scale: 1,
				rotate: 0,
			};
		}
		default: {
			// "slide"
			const e = easeOutCubic(tIn);
			const travel = (1 - e) * GLASS_SLIDE_DISTANCE;
			return {
				alpha: Math.min(e, fadeOut),
				offsetX: travel * dirX,
				offsetY: travel * dirY,
				scale: 0.96 + 0.04 * e,
				rotate: 0,
			};
		}
	}
}

/** Kept for older call sites/tests: the animation of a glass card. */
export function getGlassAnimation(annotation: AnnotationRegion, timeMs: number) {
	const state = getPopupAnimation(annotation, timeMs);
	return { alpha: state.alpha, offsetFraction: state.offsetX, scale: state.scale };
}

/** Apply an animation state to a box (keeps it centred while scaling). */
export function applyAnimationToRect(
	rect: { x: number; y: number; width: number; height: number },
	state: PopupAnimationState,
) {
	const width = rect.width * state.scale;
	const height = rect.height * state.scale;
	return {
		x: rect.x + (rect.width - width) / 2 + state.offsetX * rect.width,
		y: rect.y + (rect.height - height) / 2 + state.offsetY * rect.height,
		width,
		height,
	};
}

/**
 * The fast export path pre-renders plain pop-ups once as sprites. Anything that
 * samples the scene (glass, blur), moves (animations), ignores the camera
 * (pinned) or uses the card layout is redrawn on every frame instead.
 */
export function needsFrameComposite(annotation: AnnotationRegion): boolean {
	return (
		annotation.type === "blur" ||
		isGlassAnnotation(annotation) ||
		isRichCard(annotation) ||
		getEffectiveAnimation(annotation) !== "none" ||
		!!annotation.style?.pinToFrame ||
		getPopupTilt(annotation) !== 0
	);
}

// ---------------------------------------------------------------- drawing

let glassBuffer: HTMLCanvasElement | null = null;
function getGlassBuffer(): HTMLCanvasElement | null {
	if (typeof document === "undefined") return null;
	glassBuffer ??= document.createElement("canvas");
	return glassBuffer;
}

/**
 * Draw the frosted panel (not the text) into a box on `ctx`.
 * Call it after the scene behind it is drawn: it blurs those pixels.
 */
export function drawGlassPanel(
	ctx: CanvasRenderingContext2D,
	glass: ResolvedGlass,
	x: number,
	y: number,
	width: number,
	height: number,
	scaleFactor: number,
	/**
	 * Tilt (degrees) the caller has already applied to ctx around the card's
	 * centre. The backdrop must stay upright behind a tilted card, so we sample
	 * a wider area and draw it back with the tilt undone.
	 */
	rotationDeg = 0,
) {
	if (width <= 1 || height <= 1) return;
	const blurPx = glass.blurPx * scaleFactor;
	const cx = x + width / 2;
	const cy = y + height / 2;
	const reach = rotationDeg ? Math.hypot(width, height) / 2 : 0;
	const radius = Math.min(glass.radius * scaleFactor, width / 2, height / 2);
	const rect = { x, y, width, height, radius: radius * SQUIRCLE_RADIUS_SCALE };

	// 1) Copy what is behind the card BEFORE the shadow lands on it.
	const pad = Math.ceil(blurPx * 2);
	const canvas = ctx.canvas;
	// Upright cards sample their own box; tilted ones a circle around it.
	const left = rotationDeg ? cx - reach : x;
	const top = rotationDeg ? cy - reach : y;
	const right = rotationDeg ? cx + reach : x + width;
	const bottom = rotationDeg ? cy + reach : y + height;
	const sx = Math.max(0, Math.floor(left - pad));
	const sy = Math.max(0, Math.floor(top - pad));
	const sw = Math.min(canvas.width, Math.ceil(right + pad)) - sx;
	const sh = Math.min(canvas.height, Math.ceil(bottom + pad)) - sy;
	const buffer = blurPx > 0 ? getGlassBuffer() : null;
	let haveBackdrop = false;
	if (buffer && sw > 0 && sh > 0) {
		buffer.width = sw;
		buffer.height = sh;
		const bctx = buffer.getContext("2d");
		if (bctx) {
			bctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
			haveBackdrop = true;
		}
	}

	ctx.save();

	// 2) Soft drop shadow.
	if (glass.shadowStrength > 0 && glass.softShadow) {
		// Zoomy soft shadow: two passes, wide then contact.
		for (const layer of getSoftShadowLayers(glass)) {
			ctx.shadowColor = layer.color;
			ctx.shadowBlur = layer.blur * scaleFactor;
			ctx.shadowOffsetY = layer.offsetY * scaleFactor;
			ctx.fillStyle = glass.bottom;
			drawSquircleOnCanvas(ctx, rect);
			ctx.fill();
		}
		ctx.shadowColor = "transparent";
		ctx.shadowBlur = 0;
		ctx.shadowOffsetY = 0;
	} else if (glass.shadowStrength > 0) {
		ctx.shadowColor = glass.shadow;
		ctx.shadowBlur = 44 * scaleFactor * glass.shadowStrength;
		ctx.shadowOffsetY = 14 * scaleFactor * glass.shadowStrength;
		ctx.fillStyle = glass.bottom;
		drawSquircleOnCanvas(ctx, rect);
		ctx.fill();
		ctx.shadowColor = "transparent";
		ctx.shadowBlur = 0;
		ctx.shadowOffsetY = 0;
	}

	// 3) Everything else stays inside the rounded card.
	drawSquircleOnCanvas(ctx, rect);
	ctx.clip();

	if (haveBackdrop && buffer) {
		ctx.filter = `blur(${blurPx}px) saturate(180%)`;
		if (rotationDeg) {
			// Undo the card's tilt just for the backdrop so the scene behind stays straight.
			ctx.save();
			ctx.translate(cx, cy);
			ctx.rotate((-rotationDeg * Math.PI) / 180);
			ctx.translate(-cx, -cy);
			ctx.drawImage(buffer, sx, sy);
			ctx.restore();
		} else {
			ctx.drawImage(buffer, sx, sy);
		}
		ctx.filter = "none";
	}

	const tint = ctx.createLinearGradient(0, y, 0, y + height);
	tint.addColorStop(0, glass.top);
	tint.addColorStop(1, glass.bottom);
	ctx.fillStyle = tint;
	ctx.fillRect(x, y, width, height);

	// Very soft sheen along the top, like light catching the glass.
	const shine = ctx.createLinearGradient(0, y, 0, y + height * 0.3);
	shine.addColorStop(0, "rgba(255,255,255,0.10)");
	shine.addColorStop(1, "rgba(255,255,255,0)");
	ctx.fillStyle = shine;
	ctx.fillRect(x, y, width, height * 0.3);

	ctx.restore();

	// 4) Hairline outline, then a specular rim: bright at the top-left and
	//    bottom-right corners, fading in between (the Liquid Glass edge).
	ctx.save();
	ctx.strokeStyle = glass.hairline;
	ctx.lineWidth = Math.max(0.5, 0.75 * scaleFactor);
	drawSquircleOnCanvas(ctx, rect);
	ctx.stroke();
	const rim = ctx.createLinearGradient(x, y, x + width, y + height);
	rim.addColorStop(0, glass.rimTop);
	rim.addColorStop(0.45, glass.rimBottom);
	rim.addColorStop(1, glass.rimCorner);
	ctx.strokeStyle = rim;
	ctx.lineWidth = Math.max(1, 1.25 * scaleFactor);
	const inset = ctx.lineWidth / 2;
	drawSquircleOnCanvas(ctx, {
		x: x + inset,
		y: y + inset,
		width: width - inset * 2,
		height: height - inset * 2,
		radius: Math.max(0, radius - inset) * SQUIRCLE_RADIUS_SCALE,
	});
	ctx.stroke();
	ctx.restore();
}

// ---------------------------------------------------------------- preview CSS

/** The same glass card as CSS, for the editor preview. */
export function getGlassPreviewStyle(glass: ResolvedGlass, sizeScale: number) {
	const blur = `blur(${glass.blurPx * sizeScale}px) saturate(180%)`;
	const s = glass.shadowStrength;
	const rimPx = Math.max(1, 1.25 * sizeScale);
	return {
		backdropFilter: blur,
		WebkitBackdropFilter: blur,
		background: `linear-gradient(180deg, rgba(255,255,255,0.10) 0%, rgba(255,255,255,0) 30%), linear-gradient(180deg, ${glass.top}, ${glass.bottom})`,
		// Hairline outline, specular rim (top-left bright, bottom-right softer), drop shadow.
		boxShadow: [
			`0 0 0 ${Math.max(0.5, 0.75 * sizeScale)}px ${glass.hairline}`,
			`inset ${rimPx}px ${rimPx}px 0 -${rimPx * 0.25}px ${glass.rimTop}`,
			`inset -${rimPx}px -${rimPx}px 0 -${rimPx * 0.25}px ${glass.rimCorner}`,
			`inset 0 0 0 ${rimPx}px ${glass.rimBottom}`,
			...(s > 0 && glass.softShadow
				? getSoftShadowLayers(glass).map(
						(l) => `0 ${l.offsetY * sizeScale}px ${l.blur * sizeScale}px ${l.color}`,
					)
				: [
						s > 0
							? `0 ${14 * sizeScale * s}px ${44 * sizeScale * s}px ${glass.shadow}`
							: "",
					]),
		]
			.filter(Boolean)
			.join(", "),
		borderRadius: `${glass.radius * sizeScale}px`,
		overflow: "hidden",
	} as const;
}

/** CSS transform/opacity for an animation state on a box of the given size. */
export function getAnimationPreviewStyle(
	state: PopupAnimationState,
	width: number,
	height: number,
	/** The pop-up's own tilt in degrees, kept even when it isn't animating. */
	tilt = 0,
) {
	if (state === STILL && tilt === 0) return undefined;
	return {
		opacity: state.alpha,
		transform: `translate(${state.offsetX * width}px, ${state.offsetY * height}px) rotate(${tilt + state.rotate}deg) scale(${state.scale})`,
		transformOrigin: "center",
	} as const;
}
