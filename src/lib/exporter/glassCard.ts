/**
 * Zoomy "liquid glass" pop-up cards.
 *
 * A glass card is a text pop-up drawn on a frosted panel: whatever is behind
 * it gets blurred, then a soft tint, a bright rim and a drop shadow go on top.
 * Cards also slide in from the side and fade out, so they feel like pop-ups.
 *
 * This file is used by the exporter (canvas). The editor preview mirrors the
 * same look with CSS in AnnotationOverlay.tsx, using the constants below.
 */
import type { AnnotationRegion, GlassTint } from "@/components/video-editor/types";
import { drawSquircleOnCanvas, SQUIRCLE_RADIUS_SCALE } from "@/lib/geometry/squircle";

/** How long the slide-in and fade-out take (ms). */
export const GLASS_ENTER_MS = 420;
export const GLASS_EXIT_MS = 260;
/** How far (as a fraction of card width) the card travels while sliding in. */
export const GLASS_SLIDE_DISTANCE = 0.18;
/** Backdrop blur strength at 1920px-wide recording size. */
export const GLASS_BLUR_PX = 26;
/** Minimum corner radius at 1920px-wide recording size. */
export const GLASS_MIN_RADIUS = 22;

/** Colours for each tint. Preview CSS reads these too, so both stay in sync. */
export const GLASS_TINTS: Record<
	GlassTint,
	{ top: string; bottom: string; rimTop: string; rimBottom: string; shadow: string }
> = {
	light: {
		top: "rgba(255,255,255,0.34)",
		bottom: "rgba(255,255,255,0.14)",
		rimTop: "rgba(255,255,255,0.85)",
		rimBottom: "rgba(255,255,255,0.18)",
		shadow: "rgba(0,0,0,0.22)",
	},
	dark: {
		top: "rgba(30,30,36,0.42)",
		bottom: "rgba(10,10,14,0.58)",
		rimTop: "rgba(255,255,255,0.45)",
		rimBottom: "rgba(255,255,255,0.08)",
		shadow: "rgba(0,0,0,0.35)",
	},
};

export function isGlassAnnotation(annotation: AnnotationRegion): boolean {
	return annotation.type === "text" && !!annotation.style?.glass;
}

/** Smooth "ease out back"-ish curve: fast start, gentle settle. */
function easeOutCubic(t: number) {
	return 1 - (1 - t) ** 3;
}

/**
 * Where we are in the pop-up animation at `timeMs`.
 * alpha: 0..1 opacity. offset: -1..0, multiply by width * GLASS_SLIDE_DISTANCE.
 * The card slides in from the side it sits on (left half → from left, right half → from right).
 */
export function getGlassAnimation(annotation: AnnotationRegion, timeMs: number) {
	const duration = Math.max(1, annotation.endMs - annotation.startMs);
	// Short pop-ups get shorter animations so they never overlap.
	const enterMs = Math.min(GLASS_ENTER_MS, duration * 0.4);
	const exitMs = Math.min(GLASS_EXIT_MS, duration * 0.3);
	const intoCard = timeMs - annotation.startMs;
	const untilEnd = annotation.endMs - timeMs;

	const enter = easeOutCubic(Math.max(0, Math.min(1, intoCard / Math.max(1, enterMs))));
	const exit = Math.max(0, Math.min(1, untilEnd / Math.max(1, exitMs)));

	const centerX = annotation.position.x + annotation.size.width / 2;
	const direction = centerX >= 50 ? 1 : -1; // 1 = comes in from the right

	return {
		alpha: Math.min(enter, exit),
		offsetFraction: (1 - enter) * GLASS_SLIDE_DISTANCE * direction,
		scale: 0.96 + 0.04 * enter,
	};
}

let glassBuffer: HTMLCanvasElement | null = null;
function getGlassBuffer(): HTMLCanvasElement | null {
	if (typeof document === "undefined") return null;
	glassBuffer ??= document.createElement("canvas");
	return glassBuffer;
}

/**
 * Draw the frosted panel itself (not the text) into a box on `ctx`.
 * Must be called after the scene behind it has been drawn, because it
 * samples those pixels to blur them.
 */
export function drawGlassPanel(
	ctx: CanvasRenderingContext2D,
	tint: GlassTint,
	x: number,
	y: number,
	width: number,
	height: number,
	scaleFactor: number,
	radiusHint: number,
) {
	if (width <= 1 || height <= 1) return;
	const colors = GLASS_TINTS[tint] ?? GLASS_TINTS.light;
	const blurPx = GLASS_BLUR_PX * scaleFactor;
	const radius = Math.max(GLASS_MIN_RADIUS, radiusHint) * scaleFactor;
	const rect = { x, y, width, height, radius: radius * SQUIRCLE_RADIUS_SCALE };

	// 1) Grab what is behind the card BEFORE drawing the shadow on top of it.
	const pad = Math.ceil(blurPx * 2);
	const canvas = ctx.canvas;
	const sx = Math.max(0, Math.floor(x - pad));
	const sy = Math.max(0, Math.floor(y - pad));
	const sw = Math.min(canvas.width, Math.ceil(x + width + pad)) - sx;
	const sh = Math.min(canvas.height, Math.ceil(y + height + pad)) - sy;
	const buffer = getGlassBuffer();
	let haveBackdrop = false;
	if (buffer && sw > 0 && sh > 0) {
		buffer.width = sw;
		buffer.height = sh;
		const bctx = buffer.getContext("2d");
		if (bctx) {
			// getImageData-free copy; ignores the current transform on purpose.
			bctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
			haveBackdrop = true;
		}
	}

	ctx.save();

	// 2) Soft drop shadow under the card.
	ctx.shadowColor = colors.shadow;
	ctx.shadowBlur = 36 * scaleFactor;
	ctx.shadowOffsetY = 12 * scaleFactor;
	ctx.fillStyle = colors.bottom;
	drawSquircleOnCanvas(ctx, rect);
	ctx.fill();
	ctx.shadowColor = "transparent";
	ctx.shadowBlur = 0;
	ctx.shadowOffsetY = 0;

	// 3) Everything else stays inside the rounded card.
	drawSquircleOnCanvas(ctx, rect);
	ctx.clip();

	// Blurred, slightly boosted copy of the scene behind the card.
	if (haveBackdrop && buffer) {
		ctx.filter = `blur(${blurPx}px) saturate(170%)`;
		ctx.drawImage(buffer, sx, sy);
		ctx.filter = "none";
	}

	// Frosted tint, lighter at the top like real glass.
	const tintGradient = ctx.createLinearGradient(0, y, 0, y + height);
	tintGradient.addColorStop(0, colors.top);
	tintGradient.addColorStop(1, colors.bottom);
	ctx.fillStyle = tintGradient;
	ctx.fillRect(x, y, width, height);

	// Shine along the top edge.
	const shine = ctx.createLinearGradient(0, y, 0, y + height * 0.45);
	shine.addColorStop(0, "rgba(255,255,255,0.22)");
	shine.addColorStop(1, "rgba(255,255,255,0)");
	ctx.fillStyle = shine;
	ctx.fillRect(x, y, width, height * 0.45);

	ctx.restore();

	// 4) Bright rim: strong at the top, fading towards the bottom.
	ctx.save();
	const rim = ctx.createLinearGradient(0, y, 0, y + height);
	rim.addColorStop(0, colors.rimTop);
	rim.addColorStop(1, colors.rimBottom);
	ctx.strokeStyle = rim;
	ctx.lineWidth = Math.max(1, 1.5 * scaleFactor);
	drawSquircleOnCanvas(ctx, rect);
	ctx.stroke();
	ctx.restore();
}

/** CSS for the editor preview so it matches the export. */
export function getGlassPreviewStyle(tint: GlassTint, sizeScale: number, radiusHint: number) {
	const colors = GLASS_TINTS[tint] ?? GLASS_TINTS.light;
	const blur = `blur(${GLASS_BLUR_PX * sizeScale}px) saturate(170%)`;
	return {
		backdropFilter: blur,
		WebkitBackdropFilter: blur,
		background: `linear-gradient(180deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0) 45%), linear-gradient(180deg, ${colors.top}, ${colors.bottom})`,
		border: `${Math.max(1, 1.5 * sizeScale)}px solid ${colors.rimBottom}`,
		borderTopColor: colors.rimTop,
		boxShadow: `0 ${12 * sizeScale}px ${36 * sizeScale}px ${colors.shadow}`,
		borderRadius: `${Math.max(GLASS_MIN_RADIUS, radiusHint) * sizeScale}px`,
		overflow: "hidden",
	} as const;
}
